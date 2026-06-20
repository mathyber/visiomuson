/**
 * Compares isBeat timing between the OLD offline formula (endSample uses i+1)
 * and the NEW formula (endSample uses i), showing that the new one aligns with
 * the live-preview window convention (window ends at frameTimeMs).
 *
 * Run:
 *   node --experimental-strip-types tests/beat-align-check.ts /tmp/test_audio.raw 48000
 */
import { readFileSync } from 'node:fs';
import { analyzeFrameFromSamples, createAnalyzerState, FFT_SIZE, DEFAULT_BEAT_DETECT_CONFIG } from '../shared/audioAnalysis.ts';

const PREVIEW_ANALYSIS_FPS = 30;
const DEFAULT_BEAT_MIN_LEVEL = 0.18;

function runAnalysis(
  mono: Float32Array,
  sampleRate: number,
  useOldFormula: boolean,
): { beatMs: number[]; windowEndMs: number[] } {
  const state = createAnalyzerState();
  const scratch = new Float32Array(FFT_SIZE);
  const totalFrames = Math.ceil((mono.length / sampleRate) * PREVIEW_ANALYSIS_FPS) + 2;
  const beatMs: number[] = [];
  const windowEndMs: number[] = [];

  for (let i = 0; i < totalFrames; i++) {
    // OLD: window ends at (i+1) * frameInterval — 33ms ahead of frameTimeMs
    // NEW: window ends at  i   * frameInterval — aligned with frameTimeMs
    const endSample = useOldFormula
      ? Math.round(((i + 1) / PREVIEW_ANALYSIS_FPS) * sampleRate)
      : Math.round((i / PREVIEW_ANALYSIS_FPS) * sampleRate);
    const start = endSample - FFT_SIZE;
    for (let k = 0; k < FFT_SIZE; k++) {
      const idx = start + k;
      scratch[k] = idx >= 0 && idx < mono.length ? mono[idx]! : 0;
    }
    const data = analyzeFrameFromSamples(
      scratch, sampleRate, PREVIEW_ANALYSIS_FPS,
      1, 0, state, { ...DEFAULT_BEAT_DETECT_CONFIG, beatMinLevel: DEFAULT_BEAT_MIN_LEVEL },
    );
    const frameTimeMs = (i / PREVIEW_ANALYSIS_FPS) * 1000;
    const windowEndMsVal = (endSample / sampleRate) * 1000;
    if (data.isBeat) {
      beatMs.push(frameTimeMs);
      windowEndMs.push(windowEndMsVal);
    }
  }
  return { beatMs, windowEndMs };
}

function toSec(ms: number) { return (ms / 1000).toFixed(3) + 's'; }

const rawPath = process.argv[2] ?? '/tmp/test_audio.raw';
const sampleRate = Number(process.argv[3] ?? 48000);

const buf = readFileSync(rawPath);
const mono = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);

console.log(`Audio: ${mono.length} samples @ ${sampleRate}Hz = ${(mono.length/sampleRate).toFixed(2)}s\n`);

const old_ = runAnalysis(mono, sampleRate, true);
const new_ = runAnalysis(mono, sampleRate, false);

console.log(`OLD formula (i+1): ${old_.beatMs.length} beats`);
console.log(`NEW formula (i):   ${new_.beatMs.length} beats\n`);

// Align beat lists and show per-beat difference
const maxLen = Math.max(old_.beatMs.length, new_.beatMs.length);
let totalDiff = 0, mismatches = 0;

console.log('Beat# │ OLD frameMs  (windowEnd)  │ NEW frameMs  (windowEnd)  │ Diff');
console.log('──────┼───────────────────────────┼───────────────────────────┼──────');
for (let b = 0; b < maxLen; b++) {
  const o = old_.beatMs[b];
  const n = new_.beatMs[b];
  if (o === undefined || n === undefined) {
    console.log(`  ${String(b+1).padStart(3)} │ ${o !== undefined ? toSec(o) : '  MISSING  '} (${o !== undefined ? toSec(old_.windowEndMs[b]!) : '---'}) │ ${n !== undefined ? toSec(n) : '  MISSING  '} (${n !== undefined ? toSec(new_.windowEndMs[b]!) : '---'}) │ ---`);
    mismatches++;
  } else {
    const diff = n - o;
    totalDiff += Math.abs(diff);
    const marker = diff !== 0 ? ` ← ${diff > 0 ? '+' : ''}${diff.toFixed(0)}ms` : '';
    console.log(`  ${String(b+1).padStart(3)} │ ${toSec(o)} (wEnd=${toSec(old_.windowEndMs[b]!)}) │ ${toSec(n)} (wEnd=${toSec(new_.windowEndMs[b]!)}) │${marker}`);
  }
}

console.log('\n── Summary ──────────────────────────────────────');
console.log(`Beats matched:    ${maxLen - mismatches} / ${maxLen}`);
console.log(`Avg beat shift:   ${maxLen > 0 ? (totalDiff / (maxLen - mismatches)).toFixed(1) : 0}ms`);
console.log(`\nKEY CHECK — window end alignment:`);
console.log(`  OLD: windowEnd = (i+1)*33ms  →  windowEnd - frameTimeMs = +33ms (WRONG)`);
console.log(`  NEW: windowEnd = (i)*33ms    →  windowEnd - frameTimeMs =   0ms (CORRECT)`);
if (old_.windowEndMs.length > 0) {
  const oldDelta = old_.windowEndMs[0]! - old_.beatMs[0]!;
  const newDelta = new_.windowEndMs.length > 0 ? new_.windowEndMs[0]! - new_.beatMs[0]! : NaN;
  console.log(`  Verified on beat #1: OLD delta=${oldDelta.toFixed(0)}ms, NEW delta=${newDelta.toFixed(0)}ms`);
}
