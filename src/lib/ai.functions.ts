import { createServerFn } from "@tanstack/react-start";
import { generateText } from "ai";
import { z } from "zod";
import { buildSystemContext, createLovableAiGatewayProvider } from "./ai.server";
import { assertChatRateLimit } from "./rate-limit.server";
import {
  MAX_HISTORY_MESSAGE_LENGTH,
  MAX_HISTORY_MESSAGES,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_MESSAGE_LENGTH,
} from "./ai-limits";
import type { FilamentProfile } from "./filaments";
import type { PrinterId } from "./printers";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const chatInputSchema = z.object({
  printerId: z.string(),
  filamentType: z.string().max(40),
  profile: z.object({
    nozzleTempC: z.object({ current: z.number() }),
    bedTempC: z.object({ current: z.number() }),
    printSpeedMmS: z.object({ current: z.number() }),
    fanSpeedPercent: z.object({ current: z.number() }),
    retractionDistanceMm: z.object({ current: z.number() }),
    retractionSpeedMmS: z.object({ current: z.number() }),
    chamberTempC: z.object({ applicable: z.boolean(), current: z.number() }),
  }),
  messages: z.array(
    z.object({
      role: z.enum(["system", "user", "assistant"]),
      content: z.string().max(MAX_HISTORY_MESSAGE_LENGTH),
    }),
  )
    .min(1)
    .max(MAX_HISTORY_MESSAGES + 1)
    .refine(
      (messages) => {
        const last = messages[messages.length - 1];
        return last?.role === "user" && last.content.length <= MAX_MESSAGE_LENGTH;
      },
      { message: `Your message must be ${MAX_MESSAGE_LENGTH} characters or fewer.` },
    ),
  topic: z.string().max(200).optional(),
  imageDataUrl: z
    .string()
    .max(MAX_IMAGE_DATA_URL_LENGTH)
    .refine((v) => /^data:image\/(jpe?g|png|webp|heic|heif);base64,/i.test(v), {
      message: "Unsupported image format.",
    })
    .optional(),
});

export const chatWithAssistant = createServerFn({ method: "POST" })
  .inputValidator((data) => chatInputSchema.parse(data))
  .handler(async ({ data }) => {
    // Throttle before spending a paid AI request.
    await assertChatRateLimit();

    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) {
      throw new Error("AI assistant is not configured.");
    }

    const provider = createLovableAiGatewayProvider(apiKey);

    const context = buildSystemContext(
      data.printerId as PrinterId,
      data.filamentType,
      data.profile as unknown as FilamentProfile,
      data.topic,
      Boolean(data.imageDataUrl),
    );

    const chatMessages = data.messages.filter((m) => m.role !== "system");
    const modelMessages = chatMessages.map((message, index) => {
      const isLastUser = index === chatMessages.length - 1 && message.role === "user";
      if (!isLastUser || !data.imageDataUrl) {
        return { role: message.role, content: message.content } as const;
      }
      return {
        role: "user" as const,
        content: [
          { type: "text" as const, text: message.content },
          { type: "image" as const, image: data.imageDataUrl },
        ],
      };
    });

    const result = await generateText({
      model: provider("google/gemini-2.5-flash"),
      system: context,
      messages: modelMessages,
      temperature: 0.6,
    });

    const usage = result.usage as
      | { inputTokens?: number; outputTokens?: number; totalTokens?: number }
      | undefined;
    const promptTokens = usage?.inputTokens ?? 0;
    const completionTokens = usage?.outputTokens ?? 0;

    return {
      reply: result.text,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: usage?.totalTokens ?? promptTokens + completionTokens,
      },
    };
  });
