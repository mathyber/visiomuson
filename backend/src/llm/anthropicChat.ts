export type AnthropicContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };
export type AnthropicMessage = { role: 'user' | 'assistant'; content: string | AnthropicContentPart[] };

const DATA_URL_PATTERN = /^data:(image\/[a-zA-Z+.-]+);base64,(.*)$/s;

async function postMessage(
  apiKey: string,
  body: Record<string, unknown>,
): Promise<
  | { ok: true; content: string; stopReason: string | undefined }
  | { ok: false; status: number; detail: string }
> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    return { ok: false, status: response.status, detail };
  }

  const data = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
    stop_reason?: string;
  };
  const text = data.content?.find((part) => part.type === 'text')?.text ?? '';
  return { ok: true, content: text, stopReason: data.stop_reason };
}

/**
 * Shared Anthropic Messages API caller — mirrors llm/openaiChat.ts's fetchChatCompletionContent
 * (same retry-on-truncation shape) but for Claude's API instead: `system` is a top-level field
 * (not a message), and there's no JSON-mode param to request — the existing system prompts
 * (aiEffects/systemPrompt.ts) already instruct "Respond with a single JSON object, no other
 * text", and routes.ts's stripMarkdownFences()+JSON.parse already defend against stray fencing
 * for every provider, so this needs no extra JSON-forcing mechanism.
 */
export async function fetchAnthropicMessageContent(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: AnthropicMessage[],
  maxTokens = 4000,
): Promise<string> {
  const body: Record<string, unknown> = {
    model,
    system: systemPrompt,
    messages,
    max_tokens: maxTokens,
  };

  let result = await postMessage(apiKey, body);
  if (result.ok && result.stopReason === 'max_tokens' && !result.content) {
    body.max_tokens = Math.max(16000, maxTokens * 4);
    result = await postMessage(apiKey, body);
  }

  if (!result.ok) {
    throw new Error(`Anthropic request failed (${result.status}: ${result.detail.slice(0, 500)})`);
  }
  if (!result.content) {
    throw new Error(`Anthropic response had no content (stop_reason: ${result.stopReason ?? 'unknown'})`);
  }
  return result.content;
}

/** Content for a user turn that may carry a reference image — plain string when there's no image
 * (unchanged behavior), a content-part array (Anthropic's multimodal message shape) when there
 * is. Anthropic wants the base64 payload and media type split apart, unlike OpenAI's single
 * data: URL — parsed out of the same `data:image/...;base64,...` string validatePromptImage()
 * already accepts in routes.ts. */
export function userContent(text: string, imageDataUrl?: string): string | AnthropicContentPart[] {
  if (!imageDataUrl) return text;
  const match = imageDataUrl.match(DATA_URL_PATTERN);
  if (!match) return text;
  const [, mediaType, data] = match;
  return [
    { type: 'text', text },
    { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
  ];
}
