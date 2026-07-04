export interface AudioStructureMarker {
  timeS: number;
  kind: 'riserStart' | 'drop' | 'section';
  strength: number; // 0..1
}

export interface StructureFrameFields {
  timeSinceLastDropMs: number;
  riserIntensity: number;
  sectionIndex: number;
}

/** Riser ramp/decay fallback width when no drop follows the most recent riserStart (e.g. end of track). */
const RISER_FALLBACK_DURATION_S = 12;

const NEUTRAL_STRUCTURE_FIELDS: StructureFrameFields = {
  timeSinceLastDropMs: Infinity,
  riserIntensity: 0,
  sectionIndex: 0,
};

/**
 * Per-frame derived values from the one-time `analyzeAudioStructure()` output (shared/audioStructure.ts)
 * plus the current playback time. Pure and dependency-free so `shared/audioAnalysis.ts` can call it
 * without a circular import (audioStructure.ts itself depends on audioAnalysis.ts for the whole-track pass).
 */
export function computeStructureFrame(
  markers: AudioStructureMarker[] | undefined,
  currentTimeS: number | undefined,
): StructureFrameFields {
  if (!markers || markers.length === 0 || currentTimeS === undefined) return NEUTRAL_STRUCTURE_FIELDS;

  let lastDropTimeS = -Infinity;
  let sectionIndex = 0;
  let lastRiserStartTimeS = -Infinity;
  for (const m of markers) {
    if (m.timeS > currentTimeS) continue;
    if (m.kind === 'drop') lastDropTimeS = m.timeS;
    else if (m.kind === 'section') sectionIndex++;
    else if (m.kind === 'riserStart') lastRiserStartTimeS = m.timeS;
  }

  let riserIntensity = 0;
  if (lastRiserStartTimeS > -Infinity && lastRiserStartTimeS >= lastDropTimeS) {
    const nextDrop = markers.find(m => m.kind === 'drop' && m.timeS > lastRiserStartTimeS);
    if (nextDrop) {
      riserIntensity = nextDrop.timeS > lastRiserStartTimeS
        ? Math.max(0, Math.min(1, (currentTimeS - lastRiserStartTimeS) / (nextDrop.timeS - lastRiserStartTimeS)))
        : 0;
    } else {
      // No known upcoming drop (e.g. end of track) — triangular ramp up then back down.
      const elapsed = currentTimeS - lastRiserStartTimeS;
      const half = RISER_FALLBACK_DURATION_S / 2;
      riserIntensity = elapsed <= half
        ? Math.max(0, Math.min(1, elapsed / half))
        : Math.max(0, 1 - (elapsed - half) / half);
    }
  }

  return {
    timeSinceLastDropMs: lastDropTimeS > -Infinity ? (currentTimeS - lastDropTimeS) * 1000 : Infinity,
    riserIntensity,
    sectionIndex,
  };
}
