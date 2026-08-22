// Sanity cap on the source file, before it's ever decoded — the real size control is the
// downscale below, which bounds payload size/vision cost regardless of the source's resolution.
export const MAX_ATTACHED_IMAGE_SOURCE_BYTES = 20 * 1024 * 1024;
const ATTACHED_IMAGE_MAX_DIMENSION = 1024;
const ATTACHED_IMAGE_JPEG_QUALITY = 0.85;

/** Reads `file`, downscales it to at most ATTACHED_IMAGE_MAX_DIMENSION on its longest edge, and
 * re-encodes as JPEG — keeps the request payload and OpenAI vision token cost bounded regardless
 * of how large the original picture was. Shared by AiEffectPromptSection.tsx and
 * AiProcessorPromptSection.tsx's reference-image attach — both send the same kind of
 * `imageDataUrl` to the same backend /generate,/refine routes (routes.ts), just with a different
 * `target`. */
export async function resizeImageForPrompt(file: File): Promise<string> {
  const sourceDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('read_failed')));
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('decode_failed'));
    el.src = sourceDataUrl;
  });
  const scale = Math.min(1, ATTACHED_IMAGE_MAX_DIMENSION / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas_unsupported');
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', ATTACHED_IMAGE_JPEG_QUALITY);
}
