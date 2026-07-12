function uniqueChars(value: string): string {
  const seen = new Set<string>();
  let out = '';
  for (const ch of value) {
    if (seen.has(ch)) continue;
    seen.add(ch);
    out += ch;
  }
  return out;
}

function range(from: number, to: number): string {
  let out = '';
  for (let cp = from; cp <= to; cp += 1) out += String.fromCodePoint(cp);
  return out;
}

const CYRILLIC_UPPER = range(0x0410, 0x042F) + String.fromCodePoint(0x0401);
const CYRILLIC_LOWER = range(0x0430, 0x044F) + String.fromCodePoint(0x0451);

const BASE_FONT_TEXT = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  '0123456789',
  ' .,!?-:;()\'"@#$%&+=/<>[]{}|\\~`_^*',
  CYRILLIC_UPPER,
  CYRILLIC_LOWER,
  '\u2013\u2014\u2026\u00ab\u00bb\u2116',
  '\u00ae\u00a9\u00a7\u2709\u262f\u262d',
].join('');

export const DEFAULT_FONT_TEXT_HINT = uniqueChars(BASE_FONT_TEXT);

export function buildFontTextHint(extraText = ''): string {
  return uniqueChars(DEFAULT_FONT_TEXT_HINT + extraText);
}
