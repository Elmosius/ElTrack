import type {
  ChatSessionDetail,
  ChatSessionSummary,
} from '#/types/chatbot';
import { initialMessages } from '@/const/chatbot';
import { useCallback, useState } from 'react';
import { useChatbotSessionsActions } from './use-chatbot-sessions-actions';
import { useChatbotSessionsBootstrap } from './use-chatbot-sessions-bootstrap';
import {
  getDisplayMessages,
  mergeSessionSummary,
  type UseChatbotSessionsOptions,
} from './use-chatbot-sessions.helpers';

export function useChatbotSessions({
  userId,
  setMessages,
  setPendingPreview,
}: UseChatbotSessionsOptions) {
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeMessages, setActiveMessages] = useState(initialMessages);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [isSwitchingSession, setIsSwitchingSession] = useState(false);

  const hydrateSessionDetail = useCallback(
    (detail: ChatSessionDetail, prioritizeSession = true) => {
      const messages = getDisplayMessages(detail.messages);
      setActiveSessionId(detail.session.id);
      setActiveMessages(messages);
      setSessions((currentSessions) =>
        mergeSessionSummary(currentSessions, detail.session, prioritizeSession),
      );
      setMessages(messages);
      setPendingPreview(detail.pendingPreview);
      return detail;
    },
    [setMessages, setPendingPreview],
  );

  const {
    refreshSessions,
    selectSession,
    createSession,
    syncSessionSummary,
  } = useChatbotSessionsActions({
    userId,
    hydrateSessionDetail,
    setSessions,
    setIsSwitchingSession,
  });

  useChatbotSessionsBootstrap({
    userId,
    hydrateSessionDetail,
    setSessions,
    setActiveSessionId,
    setActiveMessages,
    setIsBootstrapping,
    setMessages,
    setPendingPreview,
  });

  return {
    state: {
      sessions,
      activeSessionId,
      activeMessages,
      isBootstrapping,
      isSwitchingSession,
    },
    actions: {
      createSession,
      selectSession,
      refreshSessions,
      syncSessionSummary,
    },
  };
}
