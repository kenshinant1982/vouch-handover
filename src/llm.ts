import OpenAI from "openai";

export class GenerationError extends Error {
  constructor(public reason: string) {
    super(reason);
  }
}

export type ChatFn = (system: string, user: string) => Promise<string>;

export const llmModel = () => process.env.LLM_MODEL || "deepseek-chat";

/** Chat call to an OpenAI-compatible endpoint (DeepSeek). Deterministic, JSON mode, 30 s timeout. */
export function createChat(): ChatFn {
  return async (system, user) => {
    const apiKey = process.env.LLM_API_KEY;
    if (!apiKey) throw new GenerationError("LLM_API_KEY is not set");
    const client = new OpenAI({ apiKey, baseURL: process.env.LLM_BASE_URL || undefined, timeout: 30_000, maxRetries: 0 });
    const res = await client.chat.completions.create({
      model: llmModel(),
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    });
    const content = res.choices[0]?.message?.content;
    if (!content) throw new Error("empty LLM response");
    return content;
  };
}
