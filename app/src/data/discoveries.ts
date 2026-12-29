// The journal's memory (spec 3.4): every compound made and every combination
// watched to its end on this device, each with the day it first happened.
// Compound and reaction ids share one list, so a restore changes all of it or
// nothing. Challenges and badges are worked out from it (progress.ts), never
// stored. It's kept in localStorage; Settings backs it up (backup.ts).

import { isRenderable } from './facts';
import type { ReactionData } from './reactions';
import type { Compound, Reaction } from './schema';

const KEY = 'atomitron.discoveries';
export type Discoveries = Record<string, string>;

export function readDiscoveries(): Discoveries {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'));
  } catch {
    return {}; // storage blocked or unreadable
  }
}

/** Keeps the whole list; false when the browser won't store it. */
export function writeDiscoveries(seen: Discoveries): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    return false;
  }
  // Ask the browser not to clear it when space runs low. It may say no.
  globalThis.navigator?.storage?.persist?.().catch(() => {});
  return true;
}

/** The compounds a reaction makes. Pure elements aren't discoveries: they are already on the table. */
export function compoundsMade(r: Reaction, data: ReactionData): Compound[] {
  return (r.products ?? []).map((p) => data.compounds.get(p.substance)).filter((c): c is Compound => !!c && !c.element && isRenderable(c.name));
}

/** Every compound some checked reaction makes, once each. */
export function makeable(data: ReactionData): Compound[] {
  return [...new Set(data.reactions.flatMap((r) => compoundsMade(r, data)))];
}

/** Every reaction that makes a compound. */
export const waysTo = (id: string, data: ReactionData) => data.reactions.filter((r) => compoundsMade(r, data).some((c) => c.id === id));

/** Records a combination and what it makes, and returns the new compounds, with the running count. */
export function discover(r: Reaction, data: ReactionData): { fresh: Compound[]; found: number; total: number } {
  const seen = readDiscoveries();
  const fresh = compoundsMade(r, data).filter((c) => !(c.id in seen));
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const isNew = fresh.length > 0 || !(r.id in seen);
  for (const id of [r.id, ...fresh.map((c) => c.id)]) seen[id] ??= day;
  // With storage blocked, it counts for this visit's message only.
  if (isNew) writeDiscoveries(seen);
  const all = makeable(data);
  return { fresh, found: all.filter((c) => c.id in seen).length, total: all.length };
}
