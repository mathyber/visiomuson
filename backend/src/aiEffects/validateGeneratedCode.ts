import { parse } from 'acorn';
import * as walk from 'acorn-walk';

// Fast fail/quality filter only — NOT the security boundary. These globals don't exist inside
// the frontend's QuickJS sandbox regardless of what static analysis catches here; this exists to
// reject obviously-wrong model output before it reaches the client.
const FORBIDDEN_IDENTIFIERS = new Set([
  'fetch', 'XMLHttpRequest', 'WebSocket', 'eval', 'Function',
  'document', 'window', 'self', 'global', 'globalThis',
  'process', 'importScripts', 'Worker', 'postMessage', 'require',
]);

export type ValidationResult = { ok: true } | { ok: false; reason: string };

export function validateGeneratedCode(code: string): ValidationResult {
  let ast: import('acorn').Program;
  try {
    ast = parse(code, { ecmaVersion: 2022, sourceType: 'script' });
  } catch (err) {
    return { ok: false, reason: `Generated code did not parse: ${(err as Error).message}` };
  }

  let hasDrawFunction = false;
  let forbidden: string | null = null;

  walk.simple(ast, {
    FunctionDeclaration(node) {
      if (node.id?.name === 'draw') hasDrawFunction = true;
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
  if (!hasDrawFunction) {
    return { ok: false, reason: 'Generated code did not define a top-level function named "draw"' };
  }
  return { ok: true };
}
