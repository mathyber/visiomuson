import type { SubtitleCue, SubtitleWord } from '@shared/renderUtils.js';
import { distributeWordsEvenly } from '@shared/renderUtils.js';
import { normalizeCues, type SubtitleParseResult } from './subtitleParse.js';

/** `[mm:ss.xx]` / `[mm:ss:xx]`, one per word (or per beat) in "enhanced" LRC. */
const LRC_TAG_RE = /\[(\d{1,2}):(\d{2})([.:]\d{1,3})?\]/g;
/** Standard LRC metadata line, e.g. `[ar:Artist]`/`[ti:Title]` — always letters before `:`, so it
 *  never collides with a digits-only timestamp tag. */
const METADATA_LINE_RE = /^\[[a-zA-Z]+:[^\]]*\]$/;
/** A bare trailing timestamp with no lyric text — the common LRC convention for marking the last
 *  line's end (some tools append e.g. `[03:45.00]` alone after the final lyric line). */
const END_MARKER_LINE_RE = /^\[(\d{1,2}):(\d{2})([.:]\d{1,3})?\]\s*$/;

function parseLrcTimestamp(mm: string, ss: string, frac: string | undefined): number {
  const minutes = parseInt(mm, 10);
  const seconds = parseInt(ss, 10);
  const fracVal = frac ? parseFloat(`0.${frac.slice(1)}`) : 0;
  return minutes * 60 + seconds + fracVal;
}

interface LrcLineTag {
  time: number;
  textAfter: string;
}

/**
 * Parses an "enhanced" LRC file (`[mm:ss.xx]word [mm:ss.xx]word ...`) into karaoke-timed cues.
 *
 * LRC has no explicit cue end time — each physical source line becomes one `SubtitleCue`
 * (matches how every enhanced-LRC authoring tool organizes a file: one sung line per file line),
 * chained so line N's end is line N+1's start (no gaps, no overlap). The final line falls back to
 * a bare trailing end-marker tag if present, else a fixed +2s trailing window.
 */
export function parseLrcFile(content: string): SubtitleParseResult {
  const warnings: string[] = [];
  const text = content.replace(/^﻿/, '').replace(/\r\n/g, '\n').trim();
  const physicalLines = text.split('\n');

  let trailingEndMarker: number | null = null;
  const lines: { tags: LrcLineTag[] }[] = [];

  for (const physicalLine of physicalLines) {
    const trimmed = physicalLine.trim();
    if (trimmed.length === 0) continue;
    if (METADATA_LINE_RE.test(trimmed)) continue;

    const endMarker = END_MARKER_LINE_RE.exec(trimmed);
    if (endMarker) {
      trailingEndMarker = parseLrcTimestamp(endMarker[1]!, endMarker[2]!, endMarker[3]);
      continue;
    }

    const parts = trimmed.split(LRC_TAG_RE);
    if (parts.length < 4) {
      warnings.push(`Skipped line with no timestamp: "${trimmed.slice(0, 40)}"`);
      continue;
    }
    if (parts[0]!.trim().length > 0) {
      warnings.push(`Discarded text before the first timestamp: "${parts[0]!.trim().slice(0, 40)}"`);
    }

    const tags: LrcLineTag[] = [];
    for (let i = 1; i + 2 < parts.length; i += 4) {
      const mm = parts[i];
      const ss = parts[i + 1];
      const frac = parts[i + 2];
      const textAfter = parts[i + 3] ?? '';
      if (mm == null || ss == null) break;
      tags.push({ time: parseLrcTimestamp(mm, ss, frac), textAfter });
    }
    if (tags.length > 0) lines.push({ tags });
  }

  const raw: SubtitleCue[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tags = lines[i]!.tags;
    const cueStart = tags[0]!.time;
    const nextLineStart = lines[i + 1]?.tags[0]?.time;
    const cueEnd = nextLineStart ?? trailingEndMarker ?? tags[tags.length - 1]!.time + 2;
    if (cueEnd <= cueStart) {
      warnings.push(`Skipped line with non-positive duration at ${cueStart.toFixed(2)}s`);
      continue;
    }

    const boundaries = [...tags.map(t => t.time), cueEnd];
    const words: SubtitleWord[] = [];
    const textSegments: string[] = [];
    for (let j = 0; j < tags.length; j++) {
      const tokens = tags[j]!.textAfter.trim().split(/\s+/).filter(t => t.length > 0);
      if (tokens.length === 0) continue;
      words.push(...distributeWordsEvenly(tokens, boundaries[j]!, boundaries[j + 1]!));
      textSegments.push(tokens.join(' '));
    }
    if (words.length === 0) {
      warnings.push(`Line with timestamps but no words at ${cueStart.toFixed(2)}s`);
      continue;
    }
    raw.push({ startTime: cueStart, endTime: cueEnd, text: textSegments.join(' '), words });
  }

  const normalized = normalizeCues(raw);
  return { cues: normalized.cues, warnings: [...warnings, ...normalized.warnings] };
}
