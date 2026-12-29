// Which compounds have been made on this device: the compound id and the day
// it was first made. Only that is kept, in localStorage. The journal (phase
// 4) can start from this list.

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

/** The compounds a reaction makes. Pure elements aren't discoveries: they are already on the table. */
export function compoundsMade(r: Reaction, data: ReactionData): Compound[] {
  return (r.products ?? []).map((p) => data.compounds.get(p.substance)).filter((c): c is Compound => !!c && !c.element && isRenderable(c.name));
}

/** Records what a reaction makes, and returns what was new, with the running count. */
export function discover(r: Reaction, data: ReactionData): { fresh: Compound[]; found: number; total: number } {
  const seen = readDiscoveries();
  const fresh = compoundsMade(r, data).filter((c) => !(c.id in seen));
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  for (const c of fresh) seen[c.id] = day;
  if (fresh.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(seen));
    } catch {
      // Storage blocked: it counts for this visit's message only.
    }
  }
  const all = new Set(data.reactions.flatMap((x) => compoundsMade(x, data).map((c) => c.id)));
  return { fresh, found: [...all].filter((id) => id in seen).length, total: all.size };
}
