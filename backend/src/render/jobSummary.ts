function safeParseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function formatDurationTag(durationSec: number): string {
  const totalSeconds = Math.max(0, Math.round(durationSec));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function extractRenderTechnical(settingsRaw: string, durationSecOverride?: number | null): string[] {
  const parsed = safeParseJson(settingsRaw);
  if (!parsed || typeof parsed !== 'object') return [];
  const data = parsed as Record<string, unknown>;

  const width = typeof data.width === 'number' ? Math.round(data.width) : null;
  const height = typeof data.height === 'number' ? Math.round(data.height) : null;
  const fps = typeof data.fps === 'number' ? Math.round(data.fps) : null;
  const quality = typeof data.quality === 'string' ? data.quality : null;
  const videoBitrate = typeof data.videoBitrate === 'number' ? Math.round(data.videoBitrate) : null;
  const durationSec = typeof durationSecOverride === 'number'
    ? durationSecOverride
    : (typeof data.durationSec === 'number' ? data.durationSec : null);

  const size = width && height ? `${width}x${height}` : null;
  const fpsTag = fps ? `${fps}fps` : null;
  const bitrateTag = videoBitrate ? `${Math.round(videoBitrate / 1_000_000)} Mbps` : null;
  const durationTag = typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
    ? formatDurationTag(durationSec)
    : null;
  return [durationTag, size, fpsTag, quality, bitrateTag].filter((v): v is string => Boolean(v));
}
