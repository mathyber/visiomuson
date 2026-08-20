import type { AddVisualKey } from '../components/addVisualKey.js';

const STORAGE_KEY = 'visiomuson.recentVisualEffects';
const MAX_RECENT = 20;

function readAll(): AddVisualKey[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is AddVisualKey => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** Cheapest possible "you actually use this" signal for the picker's Favorites tab, used only
 * as a fallback below explicit DB favorites — client-only on purpose (see CLAUDE.md's
 * no-budget/client-only constraint), most-recent-first, deduped, capped at MAX_RECENT. */
export function recordRecentlyUsedEffect(key: AddVisualKey): void {
  try {
    const next = [key, ...readAll().filter((k) => k !== key)].slice(0, MAX_RECENT);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable (private browsing, quota) — recency tracking is a nice-to-have, not
    // worth surfacing an error for.
  }
}

export function getRecentlyUsedEffects(): AddVisualKey[] {
  return readAll();
}
