import { parse } from 'acorn';
import * as walk from 'acorn-walk';

// Fast fail/quality filter only — NOT the security boundary. These globals don't exist inside
// the frontend's QuickJS sandbox regardless of what static analysis catches here; this exists to
// reject obviously-wrong model output before it reaches the client.
const FORBIDDEN_IDENTIFIERS = new Set([
  'fetch', 'XMLHttpRequest', 'WebSocket', 'eval', 'Function',
  'document', 'window', 'self', 'global', 'globalThis',
  'process', 'importScripts', 'Worker', 'postMessage', 'require',
  // Not a sandbox-escape risk, but wrong either way: "performance" doesn't exist in the sandbox
  // at all (throws), and "Date" would technically work but returns wall-clock time — which
  // desyncs the animation from the video during offline export (doesn't render in real time).
  // The system prompt tells the model to use data.time instead; reject these outright rather
  // than shipping code that only fails once it actually runs.
  'performance', 'Date',
]);

// A static "no hardcoded color literal" AST check (fillStyle/strokeStyle/addColorStop) was tried
// here and reverted: real generation data showed it rejecting a constantly-expanding set of
// legitimate neutral/structural values with no palette equivalent — 'rgba(0,0,0,0)' gradient
// fades, then '#00000000', then 'rgba(0,0,0,1)' and 'rgba(0,0,0,0.1)' vignette/darken overlays —
// each fix just surfaced the next pattern, never converging, and each false-positive rejection
// burned a real generation attempt and could exhaust a scene's retry budget for nothing. The
// "colors must come from palette[]" rule now lives in systemPrompt.ts as an instruction only.

export type ValidationResult = { ok: true } | { ok: false; reason: string };

/** `fnName` is 'draw' for AI effects, 'process' for AI processor steps (AI_PROCESSOR_SYSTEM_PROMPT) —
 * the only structural difference between the two generation targets as far as this check goes. */
export function validateGeneratedCode(code: string, fnName: 'draw' | 'process' = 'draw'): ValidationResult {
  let ast: import('acorn').Program;
  try {
    ast = parse(code, { ecmaVersion: 2022, sourceType: 'script' });
  } catch (err) {
    return { ok: false, reason: `Generated code did not parse: ${(err as Error).message}` };
  }

  let hasEntryFunction = false;
  let forbidden: string | null = null;

  walk.simple(ast, {
    FunctionDeclaration(node) {
      if (node.id?.name === fnName) hasEntryFunction = true;
    },
    Identifier(node) {
      if (!forbidden && FORBIDDEN_IDENTIFIERS.has(node.name)) {
        forbidden = node.name;
      }
    },
  });

  if (forbidden) {
    return { ok: false, reason: `Generated code referenced a disallowed identifier: ${forbidden}` };
  }
  if (!hasEntryFunction) {
    return { ok: false, reason: `Generated code did not define a top-level function named "${fnName}"` };
  }
  return { ok: true };
}
