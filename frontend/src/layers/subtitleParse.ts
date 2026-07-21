import type { SubtitleCue, SubtitleWord } from '@shared/renderUtils.js';
import { distributeWordsEvenly } from '@shared/renderUtils.js';

const TIME_RE = /^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/;
const TIME_LINE_RE = /(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}/;
/** VTT's inline karaoke timing tag, e.g. `<00:00:01.500>` between words within a cue. */
const CUE_TIMESTAMP_TAG_RE = /<((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})>/g;
/** Any other inline markup tag (`<b>`, `<i>`, `<c...>`, `<v ...>`, ...) — stripped, never rendered. */
const MARKUP_TAG_RE = /<[^>]+>/g;

function parseTimestamp(raw: string): number | null {
  const m = TIME_RE.exec(raw.trim());
  if (!m) return null;
  const [, h, mm, ss, ms] = m;
  const hours = h ? parseInt(h, 10) : 0;
  const minutes = parseInt(mm, 10);
  const seconds = parseInt(ss, 10);
  const millis = parseInt(ms.padEnd(3, '0').slice(0, 3), 10);
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

/**
 * Parses VTT inline karaoke timestamp tags within one cue's raw text into per-word timing.
 * Returns `null` when the text has no such tags (the common, non-karaoke case — caller keeps its
 * old plain-strip behavior) or when the tags are malformed/out-of-order (caller falls back to
 * even-split timing at render time rather than trusting a broken import).
 */
function parseVttKaraokeWords(
  rawText: string,
  cueStart: number,
  cueEnd: number,
): { text: string; words: SubtitleWord[] } | null {
  const parts = rawText.split(CUE_TIMESTAMP_TAG_RE);
  if (parts.length <= 1) return null;

  const segments = parts.filter((_, i) => i % 2 === 0);
  const tags = parts.filter((_, i) => i % 2 === 1);

  const boundaries: number[] = [cueStart];
  for (const tag of tags) {
    const t = parseTimestamp(tag);
    if (t == null) return null;
    boundaries.push(t);
  }
  boundaries.push(cueEnd);
  for (let i = 1; i < boundaries.length; i++) {
    if (boundaries[i]! < boundaries[i - 1]!) return null;
  }

  const words: SubtitleWord[] = [];
  const textSegments: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const tokens = segments[i]!.replace(MARKUP_TAG_RE, '').trim().split(/\s+/).filter(t => t.length > 0);
    if (tokens.length === 0) continue;
    words.push(...distributeWordsEvenly(tokens, boundaries[i]!, boundaries[i + 1]!));
    textSegments.push(tokens.join(' '));
  }
  if (words.length === 0) return null;
  return { text: textSegments.join(' '), words };
}

export interface SubtitleParseResult {
  cues: SubtitleCue[];
  warnings: string[];
}

/**
 * Clamps each word's range into `[cueStart, cueEnd]` (a cue's boundaries can move during overlap
 * trimming below), dropping words that collapse to zero/negative duration or land fully outside.
 * Returns `undefined` (not `[]`) for empty/absent input, so callers keep falling back to
 * `deriveEvenWordTiming` rather than rendering a cue with zero highlightable words.
 */
function clipWordsToCueRange(
  words: SubtitleWord[] | null | undefined,
  cueStart: number,
  cueEnd: number,
): SubtitleWord[] | undefined {
  if (!words || words.length === 0) return undefined;
  const out: SubtitleWord[] = [];
  for (const w of words) {
    const s = Math.max(w.startTime, cueStart);
    const e = Math.min(w.endTime, cueEnd);
    if (e > s) out.push({ text: w.text, startTime: s, endTime: e });
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Sorts cues by start time and trims any overlap onto the previous cue's end, dropping cues that collapse to
 * zero/negative duration. Also stamps a stable `id` on any cue missing one, so the cue editor can key its rows by
 * identity instead of array position — reordering a cue (e.g. by editing its start time past a neighbor) would
 * otherwise leave a stale, differently-keyed input showing another cue's locally-typed text. Also clips any
 * per-word karaoke timing into the (possibly trimmed) cue range.
 */
export function normalizeCues(input: SubtitleCue[]): SubtitleParseResult {
  const warnings: string[] = [];
  const sorted = [...input].sort((a, b) => a.startTime - b.startTime);
  const cues: SubtitleCue[] = [];
  for (const cue of sorted) {
    const prev = cues[cues.length - 1];
    let startTime = cue.startTime;
    if (prev && startTime < prev.endTime) {
      warnings.push(`Trimmed overlapping cue at ${startTime.toFixed(2)}s`);
      startTime = prev.endTime;
      if (startTime >= cue.endTime) continue;
    }
    const words = clipWordsToCueRange(cue.words, startTime, cue.endTime);
    cues.push({ ...cue, startTime, words, id: cue.id ?? crypto.randomUUID() });
  }
  return { cues, warnings };
}

/**
 * Parses an SRT or WebVTT subtitle file into sorted, non-overlapping cues.
 * Cue text has inline markup tags (e.g. VTT `<b>`) stripped, since only plain text is rendered.
 * Inline VTT karaoke timestamp tags (`<00:00:01.500>`) become per-word timing (`cue.words`)
 * instead of being stripped as markup. Overlapping entries are trimmed to the previous cue's end;
 * entries that become empty/invalid are dropped with a warning.
 */
export function parseSubtitleFile(content: string): SubtitleParseResult {
  const warnings: string[] = [];
  const text = content.replace(/^﻿/, '').replace(/\r\n/g, '\n').trim();
  const body = text.replace(/^WEBVTT[^\n]*\n/, '');
  const blocks = body.split(/\n{2,}/);

  const raw: SubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter(l => l.trim().length > 0);
    if (lines.length === 0) continue;

    let idx = 0;
    if (/^\d+$/.test(lines[0].trim())) idx = 1; // skip SRT sequence number
    const timeLine = lines[idx];
    if (!timeLine || !TIME_LINE_RE.test(timeLine)) continue;

    const [startRaw, endRawFull] = timeLine.split('-->');
    const endRaw = endRawFull.trim().split(/\s+/)[0]; // drop VTT cue settings (align:, position:, ...)
    const startTime = parseTimestamp(startRaw);
    const endTime = parseTimestamp(endRaw);
    if (startTime == null || endTime == null) continue;
    if (endTime <= startTime) {
      warnings.push(`Skipped cue with non-positive duration at ${startRaw.trim()}`);
      continue;
    }

    const rawCueText = lines.slice(idx + 1).join('\n');
    const karaoke = parseVttKaraokeWords(rawCueText, startTime, endTime);
    if (karaoke) {
      raw.push({ startTime, endTime, text: karaoke.text, words: karaoke.words });
      continue;
    }
    const cueText = rawCueText.replace(MARKUP_TAG_RE, '').trim();
    if (cueText.length === 0) continue;
    raw.push({ startTime, endTime, text: cueText });
  }

  const normalized = normalizeCues(raw);
  return { cues: normalized.cues, warnings: [...warnings, ...normalized.warnings] };
}
