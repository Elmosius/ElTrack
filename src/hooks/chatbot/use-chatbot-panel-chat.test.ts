// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UIMessage } from '@tanstack/ai-react';
import { useChatbotPanelChat } from './use-chatbot-panel-chat';

const threadId = '507f1f77bcf86cd799439011';

afterEach(() => vi.unstubAllGlobals());

describe('useChatbotPanelChat', () => {
  it('keeps a fast streamed assistant response and its user message on screen', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const { runId } = JSON.parse(init.body as string);
      const events = [
        { type: 'RUN_STARTED', threadId, runId },
        { type: 'TEXT_MESSAGE_START', messageId: 'reply-1', role: 'assistant' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'reply-1', delta: 'Halo kembali' },
        { type: 'TEXT_MESSAGE_END', messageId: 'reply-1' },
        { type: 'RUN_FINISHED', threadId, runId },
      ];
      return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''));
    });
    vi.stubGlobal('fetch', fetchMock);
    const onPersistAssistantMessage = vi.fn();
    const { result } = renderHook(() => useChatbotPanelChat({
      threadId, sessionMessages: [] as UIMessage[],
      activeSessionIdRef: { current: threadId },
      activeRequestIdRef: { current: 'request-1' },
      pendingPreview: null,
      onCustomEvent: vi.fn(), onPersistAssistantMessage,
    }));

    await act(async () => { await result.current.sendMessage('Hai'); });

    await waitFor(() => expect(result.current.renderedMessages.map(m => m.text)).toEqual(['Hai', 'Halo kembali']));
    expect(onPersistAssistantMessage).toHaveBeenCalledWith(expect.objectContaining({
      chatSessionId: threadId,
      assistantMessage: expect.objectContaining({ id: 'reply-1' }),
    }));
  });
});
