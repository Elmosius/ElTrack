import { persistChatbotAssistantSessionMessage } from '#/features/chatbot/chatbot.functions';
import type { ConfirmChatbotPreviewResult } from '#/types/chatbot';
import { createPreviewDismissedMarkerMessage } from '#/lib/chatbot';
import { useUser } from '#/stores/user';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useRef, useState } from 'react';
import type { UIMessage } from '@tanstack/ai-react';
import { useChatbotPanelActions } from './use-chatbot-panel-actions';
import {
  useChatbotPanelChat,
  type PersistAssistantMessageArgs,
} from './use-chatbot-panel-chat';
import {
  useChatbotErrorToast,
  useSyncedRefValue,
} from './use-chatbot-panel-effects';
import { useChatbotPanelSections } from './use-chatbot-panel-sections';
import { useChatbotPreview } from './use-chatbot-preview';
import { useChatbotSessions } from './use-chatbot-sessions';

export function useChatbotPanel() {
  const latestErrorRef = useRef<string | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);
  const persistAssistantMessageRef = useRef(
    (_args: PersistAssistantMessageArgs) => {},
  );
  const handlePreviewConfirmSuccessRef = useRef(
    async (_result: ConfirmChatbotPreviewResult) => {},
  );
  const handlePreviewDismissStartRef = useRef(async () => {});
  const handlePreviewDismissSuccessRef = useRef(async () => {});
  const chatSetMessagesRef = useRef<(messages: ReadonlyArray<UIMessage>) => void>(
    () => {},
  );
  const preview = useChatbotPreview({
    getActiveSessionId: () => activeSessionIdRef.current,
    getActiveRequestId: () => activeRequestIdRef.current,
    onDismissStart: () => handlePreviewDismissStartRef.current(),
    onConfirmSuccess: (result) => handlePreviewConfirmSuccessRef.current(result),
    onDismissSuccess: () => handlePreviewDismissSuccessRef.current(),
  });
  const router = useRouter();
  const user = useUser();
  const [composerResetVersion, setComposerResetVersion] = useState(0);

  const setSessionMessages = useCallback(
    (messages: ReadonlyArray<UIMessage>) => chatSetMessagesRef.current(messages),
    [],
  );
  const sessions = useChatbotSessions({
    userId: user?.id,
    setMessages: setSessionMessages,
    setPendingPreview: preview.actions.setPendingPreview,
  });
  const chat = useChatbotPanelChat({
    threadId: sessions.state.activeSessionId ?? 'chatbot-new',
    sessionMessages: sessions.state.activeMessages,
    activeSessionIdRef,
    activeRequestIdRef,
    pendingPreview: preview.state.pendingPreview,
    onCustomEvent: preview.actions.handleCustomEvent,
    onPersistAssistantMessage: (args) => persistAssistantMessageRef.current(args),
  });
  chatSetMessagesRef.current = chat.setMessages;
  useSyncedRefValue(activeSessionIdRef, sessions.state.activeSessionId);
  useSyncedRefValue(
    persistAssistantMessageRef,
    ({ chatSessionId, assistantMessage }: PersistAssistantMessageArgs) => {
      void persistChatbotAssistantSessionMessage({
        data: {
          chatSessionId,
          message: assistantMessage,
        },
      })
        .then((result: any) => {
          sessions.actions.syncSessionSummary(result.session);
          return sessions.actions.refreshSessions();
        })
        .catch((persistError) => {
          console.error('Persist assistant chat message error:', persistError);
        });
    },
  );
  useSyncedRefValue(
    handlePreviewConfirmSuccessRef,
    async (result: ConfirmChatbotPreviewResult) => {
      chat.setMessages([...chat.latestMessagesRef.current, result.assistantMessage]);
      sessions.actions.syncSessionSummary(result.session);
      await sessions.actions.refreshSessions();
      await router.invalidate();
    },
  );
  useSyncedRefValue(handlePreviewDismissStartRef, async () => {
    activeRequestIdRef.current = null;
    const nextMessages = [
      ...chat.latestMessagesRef.current,
      createPreviewDismissedMarkerMessage(),
    ];
    chat.latestMessagesRef.current = nextMessages;
    chat.setMessages(nextMessages);
  });
  useSyncedRefValue(handlePreviewDismissSuccessRef, async () => {
    await sessions.actions.refreshSessions();
  });

  const resetComposer = useCallback(() => {
    setComposerResetVersion((currentVersion) => currentVersion + 1);
  }, []);

  useChatbotErrorToast(chat.error, latestErrorRef);

  const {
    handleSend,
    handleClearChat,
    handleConfirmPreview,
    handleDismissPreview,
    handleSelectSession,
  } = useChatbotPanelActions({
    activeSessionIdRef,
    activeRequestIdRef,
    previewActions: preview.actions,
    sessionsActions: sessions.actions,
    sendMessage: chat.sendMessage,
    stop: chat.stop,
    resetComposer,
  });

  const sections = useChatbotPanelSections({
    sessions: sessions.state.sessions,
    activeSessionId: sessions.state.activeSessionId,
    isBootstrapping: sessions.state.isBootstrapping,
    isSwitchingSession: sessions.state.isSwitchingSession,
    isLoading: chat.isLoading,
    renderedMessages: chat.renderedMessages,
    pendingPreview: preview.state.pendingPreview,
    previewOptions: preview.state.previewOptions,
    isConfirmingPreview: preview.state.isConfirmingPreview,
    isPatchingPreview: preview.state.isPatchingPreview,
    composerResetVersion,
    handleSend,
    handleClearChat,
    handleSelectSession,
    handleConfirmPreview,
    handleDismissPreview,
    handlePatchPreviewItem: preview.actions.handlePatchPreviewItem,
  });

  return {
    sections,
    actions: {
      handleSend,
      handleConfirmPreview,
      handleDismissPreview,
      handleClearChat,
      handleSelectSession,
    },
  };
}
