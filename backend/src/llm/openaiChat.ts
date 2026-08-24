export type ChatContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string | ChatContentPart[] };

async function postChatCompletion(
  baseUrl: string,
  apiKey: string,
  body: Record<string, unknown>,
): Promise<
  | { ok: true; content: string }
  | { ok: false; status: number; detail: string }
  | { ok: false; status: 'empty'; finishReason: string | undefined }
> {
  const response = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    return { ok: false, status: response.status, detail };
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    return { ok: false, status: 'empty', finishReason: data.choices?.[0]?.finish_reason };
  }
  return { ok: true, content };
}

export interface FetchChatCompletionOptions {
  /** Defaults to 4000 — callers with a larger expected JSON response (e.g. many scenes) should raise this. */
  maxCompletionTokens?: number;
}

/**
 * Shared OpenAI-*compatible* chat-completions caller — extracted from aiEffects/providers/openai.ts
 * so aiStory's provider, and any other OpenAI-compatible provider (see providers/openAiCompatible.ts
 * — DeepSeek's API is a straight `/v1/chat/completions` clone, just a different `baseUrl`), can
 * reuse the same retry behavior instead of duplicating it: forces JSON response format, retries
 * once without `temperature` if a reasoning model rejects it, and retries once with a much larger
 * token budget if a reasoning model burned its whole budget on hidden reasoning tokens before
 * writing the visible answer. `baseUrl` has no trailing slash (e.g. `https://api.openai.com`).
 */
export async function fetchChatCompletionContent(
  baseUrl: string,
  apiKey: string,
  model: string,
  reasoningEffort: string | null,
  messages: ChatMessage[],
  temperature: number,
  opts: FetchChatCompletionOptions = {},
): Promise<string> {
  const body: Record<string, unknown> = {
    model,
    temperature,
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
    max_completion_tokens: opts.maxCompletionTokens ?? 4000,
    response_format: { type: 'json_object' },
    messages,
  };

  let result = await postChatCompletion(baseUrl, apiKey, body);
  if (!result.ok && result.status === 400 && /"param"\s*:\s*"temperature"/.test(result.detail)) {
    delete body.temperature;
    result = await postChatCompletion(baseUrl, apiKey, body);
  }

  if (!result.ok && result.status === 'empty' && result.finishReason === 'length') {
    body.max_completion_tokens = Math.max(16000, (opts.maxCompletionTokens ?? 4000) * 4);
    result = await postChatCompletion(baseUrl, apiKey, body);
  }

  if (!result.ok) {
    const detail = result.status === 'empty'
      ? `no content (finish_reason: ${result.finishReason ?? 'unknown'})`
      : `${result.status}: ${result.detail.slice(0, 500)}`;
    throw new Error(`Chat completion request to ${baseUrl} failed (${detail})`);
  }
  return result.content;
}

/** Content for a user turn that may carry a reference image — plain string when there's no image
 * (unchanged behavior), a content-part array (OpenAI's multimodal message shape) when there is. */
export function userContent(text: string, imageDataUrl?: string): string | ChatContentPart[] {
  if (!imageDataUrl) return text;
  return [
    { type: 'text', text },
    { type: 'image_url', image_url: { url: imageDataUrl } },
  ];
}

/** Cheap pre-check on user-authored text (and, when attached, a reference image) ahead of
 * spending a generation call. Fails open (not flagged) on outage or missing key — moderation is
 * defense-in-depth, not the access gate itself. */
export async function moderateText(apiKey: string | null, text: string, imageDataUrl?: string): Promise<{ flagged: boolean }> {
  if (!apiKey) return { flagged: false };

  const response = await fetch('https://api.openai.com/v1/moderations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ input: imageDataUrl ? userContent(text, imageDataUrl) : text }),
  });
  if (!response.ok) return { flagged: false };
  const data = (await response.json()) as { results?: Array<{ flagged?: boolean }> };
  return { flagged: data.results?.[0]?.flagged === true };
}
