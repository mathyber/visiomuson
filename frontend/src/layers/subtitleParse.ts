import type { SubtitleCue } from '@shared/renderUtils.js';

const TIME_RE = /^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/;
const TIME_LINE_RE = /(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}/;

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

export interface SubtitleParseResult {
  cues: SubtitleCue[];
  warnings: string[];
}

/**
 * Sorts cues by start time and trims any overlap onto the previous cue's end, dropping cues that collapse to
 * zero/negative duration. Also stamps a stable `id` on any cue missing one, so the cue editor can key its rows by
 * identity instead of array position — reordering a cue (e.g. by editing its start time past a neighbor) would
 * otherwise leave a stale, differently-keyed input showing another cue's locally-typed text.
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
    cues.push({ ...cue, startTime, id: cue.id ?? crypto.randomUUID() });
  }
  return { cues, warnings };
}

/**
 * Parses an SRT or WebVTT subtitle file into sorted, non-overlapping cues.
 * Cue text has inline markup tags (e.g. VTT `<b>`) stripped, since only plain text is rendered.
 * Overlapping entries are trimmed to the previous cue's end; entries that become empty/invalid are dropped with a warning.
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
    const cueText = lines.slice(idx + 1).join('\n').replace(/<[^>]+>/g, '').trim();
    if (startTime == null || endTime == null || cueText.length === 0) continue;
    if (endTime <= startTime) {
      warnings.push(`Skipped cue with non-positive duration at ${startRaw.trim()}`);
      continue;
    }
    raw.push({ startTime, endTime, text: cueText });
  }

  const normalized = normalizeCues(raw);
  return { cues: normalized.cues, warnings: [...warnings, ...normalized.warnings] };
}
