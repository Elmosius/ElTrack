import {
  sanitizeAssistantPreviewResponseMessage,
  toRenderedChatMessages,
} from '#/lib/chatbot';
import type { TransaksiPreviewGroup } from '#/types/chatbot';
import { initialMessages } from '@/const/chatbot';
import {
  fetchServerSentEvents,
  type UIMessage,
  useChat,
} from '@tanstack/ai-react';
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import { useSyncedRefValue } from './use-chatbot-panel-effects';

type PersistAssistantMessageArgs = {
  chatSessionId: string;
  assistantMessage: Extract<UIMessage, { role: 'assistant' }>;
};

type UseChatbotPanelChatArgs = {
  threadId: string;
  sessionMessages: ReadonlyArray<UIMessage>;
  activeSessionIdRef: MutableRefObject<string | null>;
  activeRequestIdRef: MutableRefObject<string | null>;
  pendingPreview: TransaksiPreviewGroup | null;
  onCustomEvent: (eventType: string, value: unknown) => void;
  onPersistAssistantMessage: (args: PersistAssistantMessageArgs) => void;
};

export function useChatbotPanelChat({
  threadId,
  sessionMessages,
  activeSessionIdRef,
  activeRequestIdRef,
  pendingPreview,
  onCustomEvent,
  onPersistAssistantMessage,
}: UseChatbotPanelChatArgs) {
  const latestMessagesRef = useRef<ReadonlyArray<UIMessage>>(initialMessages);
  const [finished, setFinished] = useState<{
    threadId: string;
    message: UIMessage;
  } | null>(null);
  const { messages, sendMessage, setMessages, stop, isLoading, error } = useChat({
    threadId,
    connection: fetchServerSentEvents('/api/chat', () => ({
      body: {
        chatSessionId: activeSessionIdRef.current,
        requestId: activeRequestIdRef.current,
      },
    })),
    initialMessages: [...sessionMessages],
    onCustomEvent,
    onFinish: (message) => {
      setFinished({ threadId, message });
    },
  });

  useEffect(() => {
    if (!finished) return;
    if (finished.threadId !== threadId || threadId !== activeSessionIdRef.current) {
      setFinished(null);
      return;
    }
    if (!messages.some((item) => item.id === finished.message.id)) return;
    setFinished(null);
    const message = finished.message;
    if (message.role !== 'assistant') return;

    // v1 can finish a stream before React publishes the final message snapshot.
    const sanitizedMessage = sanitizeAssistantPreviewResponseMessage(message, pendingPreview);
    if (sanitizedMessage !== message) {
      setMessages(messages.map((item) =>
        item.id === message.id ? sanitizedMessage : item,
      ));
    }
    onPersistAssistantMessage({
      chatSessionId: threadId,
      assistantMessage: sanitizedMessage as Extract<UIMessage, { role: 'assistant' }>,
    });
  }, [
    finished,
    messages,
    threadId,
    activeSessionIdRef,
    pendingPreview,
    setMessages,
    onPersistAssistantMessage,
  ]);

  const deferredMessages = useDeferredValue(messages);
  const renderedMessages = useMemo(
    () => toRenderedChatMessages([...deferredMessages]),
    [deferredMessages],
  );

  useSyncedRefValue(latestMessagesRef, messages);

  return {
    messages,
    latestMessagesRef,
    renderedMessages,
    sendMessage,
    setMessages,
    stop,
    isLoading,
    error,
  };
}

export type { PersistAssistantMessageArgs };
