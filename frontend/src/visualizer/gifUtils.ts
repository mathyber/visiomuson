/**
 * Utilities for decoding animated GIF frames using the browser's ImageDecoder API.
 * ImageDecoder is available in Chrome 94+ and works in both main thread and workers.
 * Workers that need frame-accurate GIF rendering import from here.
 */

export interface GifFrameData {
  frames: ImageBitmap[];
  /** Per-frame display duration in milliseconds. */
  delayMs: number[];
  /** Sum of all frame delays — used for loop arithmetic. */
  totalMs: number;
}

/**
 * Decodes all frames of an animated GIF blob.
 * Returns null when ImageDecoder is unavailable or the GIF has ≤1 frame (static).
 * In the null case callers should fall back to createImageBitmap(blob).
 */
export async function decodeGifFrames(blob: Blob): Promise<GifFrameData | null> {
  // Feature-detect; ImageDecoder is not in all environments (Firefox, Safari).
  if (typeof ImageDecoder === 'undefined') return null;
  if (!await ImageDecoder.isTypeSupported('image/gif')) return null;

  try {
    // arrayBuffer is more widely supported than stream() in some Chrome builds
    const buf = await blob.arrayBuffer();
    const decoder = new ImageDecoder({ data: buf, type: 'image/gif' });
    await decoder.tracks.ready;

    const track = decoder.tracks.selectedTrack;
    const frameCount = track?.frameCount ?? 0;
    // Don't check track.animated — it can be false even for multi-frame GIFs in some builds
    if (!track || frameCount <= 1) {
      decoder.close();
      return null;
    }

    const frames: ImageBitmap[] = [];
    const delayMs: number[] = [];

    for (let i = 0; i < frameCount; i++) {
      // eslint-disable-next-line no-await-in-loop
      const result = await decoder.decode({ frameIndex: i });
      const vf = result.image;
      // eslint-disable-next-line no-await-in-loop
      const bmp = await createImageBitmap(vf);
      // duration is in microseconds; default GIF frame delay is 100 ms.
      delayMs.push((vf.duration ?? 100_000) / 1000);
      vf.close();
      frames.push(bmp);
    }

    decoder.close();

    const totalMs = delayMs.reduce((a, b) => a + b, 0);
    return { frames, delayMs, totalMs };
  } catch {
    return null;
  }
}

/** Returns the correct frame bitmap for the given absolute playback time (ms). */
export function gifFrameAtTime(gifData: GifFrameData, timeMs: number): ImageBitmap {
  const { frames, delayMs, totalMs } = gifData;
  if (frames.length === 1 || totalMs === 0) return frames[0];
  const t = timeMs % totalMs;
  let elapsed = 0;
  for (let i = 0; i < delayMs.length; i++) {
    elapsed += delayMs[i];
    if (t < elapsed) return frames[i];
  }
  return frames[frames.length - 1];
}

/** Releases all ImageBitmaps in a GifFrameData. Call when the layer is removed or its URL changes. */
export function closeGifFrames(gifData: GifFrameData): void {
  for (const bmp of gifData.frames) bmp.close();
}
