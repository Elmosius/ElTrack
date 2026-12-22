import { toServerSentEventsResponse } from '@tanstack/ai';
import { createFileRoute } from '@tanstack/react-router';
import { auth } from '#/lib/auth/server';
import { parseChatbotRequest } from '#/features/chatbot/services/chatbot-request.server';
import {
  createChatbotStream,
  persistChatUserMessage,
} from '#/features/chatbot/chatbot.server';

export const Route = createFileRoute('/api/chat')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const session = await auth.api.getSession({
          headers: request.headers,
        });

        if (!session) {
          return new Response('Unauthorized', { status: 401 });
        }

        try {
          const { chatSessionId, requestId, runId, messages } = await parseChatbotRequest(request);

          const abortController = new AbortController();
          if (request.signal.aborted) {
            abortController.abort();
          } else {
            request.signal.addEventListener('abort', () => abortController.abort(), { once: true });
          }

          await persistChatUserMessage(
            session.user.id,
            chatSessionId,
            messages,
          );

          const stream = await createChatbotStream({
            userId: session.user.id,
            chatSessionId,
            requestId,
            runId,
            messages,
            abortController,
          });

          return toServerSentEventsResponse(stream, {
            abortController,
          });
        } catch (error) {
          if (error instanceof Response) {
            return error;
          }
          console.error('Chatbot route error:', error);
          return new Response('Gagal memproses permintaan chatbot.', { status: 500 });
        }
      },
    },
  },
});
