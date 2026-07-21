import type { SubtitleCue, SubtitleWord } from '@shared/renderUtils.js';
import { distributeWordsEvenly } from '@shared/renderUtils.js';
import { normalizeCues, type SubtitleParseResult } from './subtitleParse.js';

const ASS_TIME_RE = /^(\d+):(\d{2}):(\d{2})\.(\d{2})$/;
/** `{\kNN}` / `{\KNN}` / `{\kfNN}` / `{\koNN}` — all treated identically, a flat duration advance
 *  in centiseconds. No fill-sweep/outline-sweep visual distinction (consistent with this
 *  project's "discrete per-word color" karaoke scope, not a wipe). */
const KARAOKE_TAG_RE = /\{\\k[fFoO]?(\d+)\}/g;
/** Any other override block, e.g. `{\pos(400,300)}` — stripped as inert, applied after the
 *  karaoke-tag split so it never eats a `\k` tag first. */
const OVERRIDE_TAG_RE = /\{[^}]*\}/g;

function parseAssTimestamp(raw: string): number | null {
  const m = ASS_TIME_RE.exec(raw.trim());
  if (!m) return null;
  const [, h, mm, ss, cs] = m;
  return parseInt(h!, 10) * 3600 + parseInt(mm!, 10) * 60 + parseInt(ss!, 10) + parseInt(cs!, 10) / 100;
}

/** Splits a Dialogue/Format line into `fieldCount` comma-delimited fields, leaving the LAST field
 *  (`Text`, always the final column per the ASS spec) intact even if it itself contains commas. */
function splitAssFields(line: string, fieldCount: number): string[] {
  const fields: string[] = [];
  let rest = line;
  for (let i = 0; i < fieldCount - 1; i++) {
    const idx = rest.indexOf(',');
    if (idx === -1) { fields.push(rest); rest = ''; break; }
    fields.push(rest.slice(0, idx));
    rest = rest.slice(idx + 1);
  }
  fields.push(rest);
  while (fields.length < fieldCount) fields.push('');
  return fields;
}

/**
 * Minimal ASS/SSA parser for karaoke import only. Reads `[Events]` → `Dialogue:` lines for
 * `Start`/`End`/`Text` (column positions read from the section's own `Format:` line, not
 * hardcoded) and `{\k}`-family tags for per-word timing. Deliberately does NOT support:
 * `[V4+ Styles]` (styling/positioning), `\pos`/`\move`/`\org`/`\clip`, multiple named
 * styles/actors, or combining a `\k` tag with other overrides in the same `{...}` block.
 * `Comment:` lines are skipped; any other standalone `{...}` override tag is stripped as inert.
 */
export function parseAssFile(content: string): SubtitleParseResult {
  const warnings: string[] = [];
  const text = content.replace(/^﻿/, '').replace(/\r\n/g, '\n');

  const eventsMatch = /^\[Events\][^\n]*\n([\s\S]*?)(?=\n\[|$)/im.exec(text);
  if (!eventsMatch) return { cues: [], warnings: ['No [Events] section found in file.'] };
  const eventLines = eventsMatch[1]!.split('\n');

  const formatLine = eventLines.find(l => /^Format:/i.test(l.trim()));
  if (!formatLine) return { cues: [], warnings: ['No Format: line found in [Events] section.'] };
  const formatFields = formatLine.replace(/^Format:/i, '').split(',').map(f => f.trim());
  const startIdx = formatFields.findIndex(f => f.toLowerCase() === 'start');
  const endIdx = formatFields.findIndex(f => f.toLowerCase() === 'end');
  const textIdx = formatFields.findIndex(f => f.toLowerCase() === 'text');
  if (startIdx === -1 || endIdx === -1 || textIdx === -1) {
    return { cues: [], warnings: ['Format: line is missing Start/End/Text columns.'] };
  }

  const raw: SubtitleCue[] = [];
  for (const line of eventLines) {
    const trimmed = line.trim();
    if (!/^Dialogue:/i.test(trimmed)) continue;
    const fields = splitAssFields(trimmed.replace(/^Dialogue:\s*/i, ''), formatFields.length);

    const startTime = parseAssTimestamp(fields[startIdx]!);
    const endTime = parseAssTimestamp(fields[endIdx]!);
    if (startTime == null || endTime == null) continue;
    if (endTime <= startTime) {
      warnings.push(`Skipped Dialogue line with non-positive duration at ${fields[startIdx]}`);
      continue;
    }

    const rawText = (fields[textIdx] ?? '').replace(/\\N/g, '\n').replace(/\\[nh]/g, ' ');
    const parts = rawText.split(KARAOKE_TAG_RE); // alternating [leading, cs1, mid1, cs2, mid2, ...]

    if (parts.length <= 1) {
      // No \k tags — plain dialogue line. Strip remaining overrides, fall back to even-split
      // timing at render time (`cue.words` left undefined).
      const plain = rawText.replace(OVERRIDE_TAG_RE, '').trim();
      if (plain.length === 0) continue;
      raw.push({ startTime, endTime, text: plain });
      continue;
    }

    const words: SubtitleWord[] = [];
    const textSegments: string[] = [];
    let cursor = startTime;
    let pendingTokens = rawText.startsWith('{') ? [] : parts[0]!.replace(OVERRIDE_TAG_RE, '').trim().split(/\s+/).filter(t => t.length > 0);

    for (let i = 1; i + 1 < parts.length; i += 2) {
      const centiseconds = parseInt(parts[i]!, 10);
      const segText = (parts[i + 1] ?? '').replace(OVERRIDE_TAG_RE, '').trim();
      const segStart = cursor;
      const segEnd = cursor + (Number.isFinite(centiseconds) ? centiseconds / 100 : 0);
      cursor = segEnd;

      const tokens = [...pendingTokens, ...segText.split(/\s+/).filter(t => t.length > 0)];
      pendingTokens = [];
      if (tokens.length === 0) continue;
      words.push(...distributeWordsEvenly(tokens, segStart, segEnd));
      textSegments.push(tokens.join(' '));
    }

    if (words.length === 0) {
      warnings.push(`Dialogue line at ${startTime.toFixed(2)}s had karaoke tags but no words.`);
      continue;
    }
    raw.push({ startTime, endTime, text: textSegments.join(' '), words });
  }

  const normalized = normalizeCues(raw);
  return { cues: normalized.cues, warnings: [...warnings, ...normalized.warnings] };
}
