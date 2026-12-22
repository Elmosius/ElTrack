import { chatParamsFromRequest, type UIMessage } from '@tanstack/ai';
import { z } from 'zod';
import { objectIdSchema } from '#/lib/object-id';
import { previewDismissedMarkerText } from '#/lib/chatbot/dismiss-marker';

const userContentSchema = z.union([
  z.string(),
  z.array(
    z.discriminatedUnion('type', [
      z.object({ type: z.literal('text'), text: z.string() }),
      z.object({
        type: z.literal('image'),
        source: z.object({
          type: z.literal('data'),
          value: z.string().min(1),
          mimeType: z.string().startsWith('image/'),
        }),
      }),
    ]),
  ),
]);

export async function parseChatbotRequest(request: Request) {
  const params = await chatParamsFromRequest(request);
  const session = objectIdSchema.safeParse(params.threadId);
  const { chatSessionId, requestId } = params.forwardedProps;

  if (
    !session.success ||
    chatSessionId !== session.data ||
    typeof requestId !== 'string' ||
    !requestId.trim() ||
    !params.runId
  ) {
    throw new Response('Chat session atau request tidak valid.', { status: 400 });
  }

  const messages: UIMessage[] = [];
  for (const message of params.messages) {
    // Keep content as history, not client-declared tools or system instructions.
    if (!('content' in message) || !message.id) {
      continue;
    }

    const role: string = message.role;
    if (role === 'user') {
      const parsed = userContentSchema.safeParse(message.content);
      if (!parsed.success) {
        throw new Response('Pesan chatbot tidak valid.', { status: 400 });
      }
      const parts: UIMessage['parts'] =
        typeof parsed.data === 'string'
          ? [{ type: 'text', content: parsed.data }]
          : parsed.data.map((part) =>
              part.type === 'text' ? { type: 'text', content: part.text } : part,
            );
      messages.push({ id: message.id, role: 'user', parts });
    } else if (role === 'assistant' && typeof message.content === 'string') {
      messages.push({
        id: message.id,
        role: 'assistant',
        parts: [{ type: 'text', content: message.content }],
      });
    } else if (role === 'system' && message.content === previewDismissedMarkerText) {
      messages.push({
        id: message.id,
        role: 'system',
        parts: [{ type: 'text', content: previewDismissedMarkerText }],
      });
    }
  }

  return { chatSessionId: session.data, requestId, runId: params.runId, messages };
}
