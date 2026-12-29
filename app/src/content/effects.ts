// What the reaction stage may show of how a reaction looks: light, bubbles,
// smoke and settling solid. Each effect is tied to a verified statement by its
// record id, and `quote` is the wording in it that the drawing rests on. The
// stage draws an effect only while that statement is renderable and still
// says so, and a test fails the build if one stops matching. A reaction whose
// source describes no light gets none: its energy is drawn as rings instead.

import type { Fact, Reaction } from '../data/schema';
import { isRenderable } from '../data/facts';

export type Effect =
  | { kind: 'light'; /** CSS variables: the glow, then the sparks. */ colors: [string, string]; strength: number }
  | { kind: 'bubbles' }
  | { kind: 'smoke' }
  | { kind: 'settle' };

interface EffectSource {
  record: string;
  quote: string;
  effect: Effect;
}

const light = (glow: string, strength = 1, sparks = glow): Effect => ({ kind: 'light', colors: [`--light-${glow}`, `--light-${sparks}`], strength });

/** `plain` is light whose color the source doesn't give. */
export const EFFECTS: EffectSource[] = [
  { record: 'sodium-chlorine.summary.1', quote: 'a great deal of light', effect: light('plain') },
  { record: 'lithium-chlorine.summary.1', quote: 'glowing, bright flame', effect: light('plain') },
  { record: 'sodium-bromine.summary.1', quote: 'luminescence', effect: light('plain', 0.6) },
  { record: 'magnesium-oxygen.summary.1', quote: 'very bright white flame', effect: light('white') },
  { record: 'lithium-oxygen.summary.1', quote: 'strongly red-tinged flame', effect: light('red') },
  { record: 'calcium-oxygen.summary.1', quote: 'bright white flame with a touch of red', effect: light('white', 1, 'red') },
  { record: 'hydrogen-oxygen.summary.1', quote: 'pale blue flame', effect: light('pale-blue', 0.55) },
  { record: 'carbon-monoxide-oxygen.summary.1', quote: 'flame has very little color', effect: light('plain', 0.35) },
  { record: 'sulfur-oxygen.summary.1', quote: 'blue flame', effect: light('blue', 0.6) },
  { record: 'methane-oxygen.summary.1', quote: 'light blue glow', effect: light('pale-blue', 0.8) },
  { record: 'propane-oxygen.summary.1', quote: 'energy as light and heat', effect: light('plain') },
  { record: 'ethane-oxygen.summary.1', quote: 'energy as light and heat', effect: light('plain') },
  { record: 'zinc-sulfur.summary.1', quote: 'a lot of light and heat', effect: light('plain') },
  { record: 'potassium-water.summary.1', quote: 'lilac-colored flame', effect: light('lilac') },
  { record: 'zinc-oxygen.summary.1', quote: 'fumes of zinc oxide', effect: { kind: 'smoke' } },
  { record: 'ammonia-hydrogen-chloride.summary.1', quote: 'thick white smoke', effect: { kind: 'smoke' } },
  { record: 'lithium-water.summary.1', quote: 'fizzing', effect: { kind: 'bubbles' } },
  { record: 'calcium-water.summary.1', quote: 'Bubbles of hydrogen gas', effect: { kind: 'bubbles' } },
  { record: 'calcium-water.summary.1', quote: 'white precipitate', effect: { kind: 'settle' } },
  { record: 'water-splitting.summary.1', quote: 'Bubbles of hydrogen', effect: { kind: 'bubbles' } },
];

/** The effects a reaction's own verified statements support, with the statement. */
export function effectsFor(r: Reaction): { effects: Effect[]; statement: Fact<string> | null } {
  const effects: Effect[] = [];
  let statement: Fact<string> | null = null;
  for (const f of r.summary) {
    if (!isRenderable(f)) continue;
    for (const e of EFFECTS) {
      if (e.record !== f.verification.recordId || !String(f.value).includes(e.quote)) continue;
      effects.push(e.effect);
      statement = f as Fact<string>;
    }
  }
  return { effects, statement };
}
