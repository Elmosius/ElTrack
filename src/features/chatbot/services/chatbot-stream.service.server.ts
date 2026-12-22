import type { ModelMessage, UIMessage } from '@tanstack/ai';
import {
  chat,
  convertMessagesToModelMessages,
  maxIterations,
  toolDefinition,
} from '@tanstack/ai';
import { geminiText } from '@tanstack/ai-gemini';
import {
  chatbotPreviewEventName,
  previewTransaksiToolInputSchema,
  transaksiPreviewGroupSchema,
} from '../chatbot.schema';
import {
  getGeminiTextModel,
  getGeminiVisionModel,
  getPendingPreview,
} from '../chatbot.shared.server';
import { shouldIncludeChatbotFinancialContext } from './chatbot-financial-insight-intent.server';
import { getChatbotMasterData } from './chatbot-master-data.service.server';
import { getChatbotFinancialContextService } from './chatbot-financial-context.server';
import { buildResolvedPreview } from './chatbot-preview.service.server';
import { classifyPreviewIntent } from './chatbot-preview-intent.server';
import { buildChatbotSystemPrompt } from './chatbot-system-prompt.server';
import {
  getChatSessionOrThrow,
  updateChatSessionPendingPreviewService,
} from './chatbot-session.service.server';
import {
  getLatestUserMessageText,
  hasImageContent,
  sanitizeMessagesForModel,
} from './chatbot-stream-utils.server';

const previewTransaksiTool = toolDefinition({
  name: 'preview_transaksi',
  description:
    'Siapkan preview transaksi sebelum disimpan ke tabel. Gunakan tool ini saat user mengirim foto struk, meminta dibuatkan transaksi dari teks, atau memberi koreksi pada preview aktif. Bisa memuat satu atau beberapa transaksi sekaligus. Isi field dengan hasil ekstraksi terbaikmu dan pakai label kategori/metode/tipe yang paling cocok dari daftar yang tersedia.',
  inputSchema: previewTransaksiToolInputSchema,
  outputSchema: transaksiPreviewGroupSchema,
});

export async function createChatbotStreamService({
  userId,
  chatSessionId,
  requestId,
  runId,
  messages,
  abortController,
}: {
  userId: string;
  chatSessionId: string;
  requestId: string;
  runId: string;
  messages: Array<UIMessage | ModelMessage>;
  abortController: AbortController;
}) {
  const session = await getChatSessionOrThrow(userId, chatSessionId);
  let requestStartedAt = session.updatedAt?.getTime?.() ?? Date.now();
  const activePreview = getPendingPreview(session.pendingPreview);
  const latestUserMessage = getLatestUserMessageText(messages);
  const hasImage = hasImageContent(messages);
  const previewIntent = classifyPreviewIntent({
    latestUserMessage,
    activePreview,
    hasImageContent: hasImage,
  });
  const previewContext =
    activePreview && previewIntent === 'update-preview' ? activePreview : null;

  if (activePreview && previewIntent === 'new-preview') {
    const clearedSession = await updateChatSessionPendingPreviewService(
      userId,
      chatSessionId,
      null,
    );
    requestStartedAt = clearedSession.updatedAt
      ? new Date(clearedSession.updatedAt).getTime()
      : Date.now();
  }

  const shouldIncludeFinancialContext = shouldIncludeChatbotFinancialContext({
    previewIntent,
    latestUserMessage,
  });
  const [masterData, financialContext] = await Promise.all([
    getChatbotMasterData(userId),
    shouldIncludeFinancialContext
      ? getChatbotFinancialContextService(userId)
      : Promise.resolve(null),
  ]);
  const model = hasImage ? getGeminiVisionModel() : getGeminiTextModel();
  const promptMode = previewIntent === 'chat' ? 'chat' : 'preview';

  const chatOptions = {
    adapter: geminiText(model),
    threadId: chatSessionId,
    runId,
    abortController,
    systemPrompts: [
      buildChatbotSystemPrompt({
        mode: promptMode,
        masterData,
        activePreview: previewContext,
        financialContext,
      }),
    ],
    messages: convertMessagesToModelMessages(
      sanitizeMessagesForModel(messages, {
        stripPreviewAssistantText: promptMode === 'chat',
      }),
    ),
  };

  if (previewIntent === 'chat') {
    return chat(chatOptions);
  }

  return chat({
    ...chatOptions,
    tools: [
      previewTransaksiTool.server(async (args, context) => {
        const normalizedArgs = previewTransaksiToolInputSchema.parse(args);
        const preview = buildResolvedPreview(
          normalizedArgs,
          masterData,
          {
            activePreview: previewContext,
            latestUserMessage,
          },
        );
        const latestSession = await getChatSessionOrThrow(userId, chatSessionId);
        const latestUpdatedAt =
          latestSession.updatedAt?.getTime?.() ?? requestStartedAt;

        if (latestUpdatedAt > requestStartedAt) {
          return preview;
        }

        await updateChatSessionPendingPreviewService(
          userId,
          chatSessionId,
          preview,
        );
        context?.emitCustomEvent(chatbotPreviewEventName, {
          chatSessionId,
          requestId,
          preview,
        });
        return preview;
      }),
    ],
    agentLoopStrategy: maxIterations(1),
  });
}
