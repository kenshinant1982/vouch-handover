import OpenAI from "openai";
import { logger } from "./logger.js";

export class GenerationError extends Error {
  constructor(public reason: string) {
    super(reason);
  }
}

export type ChatFn = (system: string, user: string) => Promise<string>;

export const llmModel = () => process.env.LLM_MODEL || "deepseek-chat";

const positiveInt = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

/** Settings read from the environment on every call (never includes the API key). */
export function llmConfig() {
  return {
    model: llmModel(),
    timeoutMs: positiveInt(process.env.LLM_TIMEOUT_MS, 90_000),
    // DeepSeek `reasoning_effort`: low | high | max (see .env.example). Empty = provider default.
    effort: process.env.LLM_EFFORT?.trim() || undefined,
    maxTokens: positiveInt(process.env.LLM_MAX_TOKENS, 8000),
  };
}

/** Chat call to an OpenAI-compatible endpoint (DeepSeek) in JSON mode. */
export function createChat(): ChatFn {
  return async (system, user) => {
    const apiKey = process.env.LLM_API_KEY;
    if (!apiKey) throw new GenerationError("LLM_API_KEY is not set");
    const cfg = llmConfig();
    logger.info({ model: cfg.model, timeoutMs: cfg.timeoutMs, effort: cfg.effort ?? null, maxTokens: cfg.maxTokens }, "llm request");
    const client = new OpenAI({ apiKey, baseURL: process.env.LLM_BASE_URL || undefined, timeout: cfg.timeoutMs, maxRetries: 0 });
    const res = await client.chat.completions.create({
      model: cfg.model,
      temperature: 0, // ignored by DeepSeek thinking mode, harmless
      max_tokens: cfg.maxTokens,
      response_format: { type: "json_object" },
      ...(cfg.effort ? ({ reasoning_effort: cfg.effort } as object) : {}),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    });
    const content = res.choices[0]?.message?.content;
    // DeepSeek JSON mode can return only spaces when it cannot produce JSON; the extractor retries.
    if (!content || content.trim() === "") throw new Error(`empty LLM response (finish_reason=${res.choices[0]?.finish_reason})`);
    return content;
  };
}
