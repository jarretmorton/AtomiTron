// What the reaction stage may show of how a reaction looks: flames, light,
// bubbles, smoke and settling solid. Each effect is tied to a verified statement by its
// record id, and `quote` is the wording in it that the drawing rests on. The
// stage draws an effect only while that statement is renderable and still
// says so, and a test fails the build if one stops matching. A reaction whose
// source describes no light or burning gets none: its energy is drawn as rings instead.

import type { Fact, Reaction } from '../data/schema';
import { isRenderable } from '../data/facts';

interface Colored {
  /** CSS variables: the glow, then the sparks. */
  colors: [string, string];
  strength: number;
  /** The source doesn't say what color it is, so it is drawn in a plain one. */
  colorUnknown: boolean;
}

export type Effect = { /** Named on the picture while it happens. */ label: string } & (
  | ({ kind: 'light' } & Colored)
  | ({ kind: 'flame' } & Colored)
  | { kind: 'bubbles' }
  | { kind: 'smoke' }
  | { kind: 'settle' }
);

interface EffectSource {
  record: string;
  quote: string;
  effect: Effect;
}

const colored = (glow: string, strength: number, sparks: string): Colored => ({ colors: [`--light-${glow}`, `--light-${sparks}`], strength, colorUnknown: glow === 'plain' });
const light = (label: string, glow: string, strength = 1): Effect => ({ kind: 'light', label, ...colored(glow, strength, glow) });
const flame = (label: string, glow: string, strength = 1, sparks = glow): Effect => ({ kind: 'flame', label, ...colored(glow, strength, sparks) });

/** `plain` is light whose color the source doesn't give. */
export const EFFECTS: EffectSource[] = [
  { record: 'sodium-chlorine.summary.1', quote: 'a great deal of light and heat', effect: light('Light and heat', 'plain') },
  { record: 'sodium-bromine.summary.1', quote: 'luminescence', effect: light('Giving off light', 'plain', 0.6) },
  { record: 'zinc-sulfur.summary.1', quote: 'a lot of light and heat', effect: light('Light and heat', 'plain') },
  { record: 'lithium-chlorine.summary.1', quote: 'glowing, bright flame', effect: flame('Burning', 'plain') },
  { record: 'magnesium-oxygen.summary.1', quote: 'very bright white flame', effect: flame('Burning', 'white') },
  { record: 'lithium-oxygen.summary.1', quote: 'strongly red-tinged flame', effect: flame('Burning', 'red') },
  { record: 'calcium-oxygen.summary.1', quote: 'bright white flame with a touch of red', effect: flame('Burning', 'white', 1, 'red') },
  { record: 'hydrogen-oxygen.summary.1', quote: 'pale blue flame', effect: flame('Burning', 'pale-blue', 0.6) },
  { record: 'carbon-oxygen.summary.1', quote: 'Carbon burns', effect: flame('Burning', 'plain', 0.7) },
  { record: 'carbon-monoxide-oxygen.summary.1', quote: 'flame has very little color', effect: { ...flame('Burning', 'plain', 0.45), colorUnknown: false } as Effect },
  { record: 'sulfur-oxygen.summary.1', quote: 'blue flame', effect: flame('Burning', 'blue', 0.7) },
  { record: 'methane-oxygen.summary.1', quote: 'light blue glow', effect: flame('Burning', 'pale-blue', 0.9) },
  { record: 'propane-oxygen.summary.1', quote: 'combustion reaction, so it gives off energy as light and heat', effect: flame('Combustion', 'plain') },
  { record: 'ethane-oxygen.summary.1', quote: 'energy as light and heat', effect: flame('Combustion', 'plain') },
  { record: 'aluminum-oxygen.hazard.why.0', quote: 'burns with an intense flame', effect: flame('Burning', 'plain') },
  { record: 'hydrogen-chlorine.summary.1', quote: 'very hot flame', effect: flame('Burning', 'plain', 0.7) },
  { record: 'hydrogen-bromine.summary.1', quote: 'keep a flame burning', effect: flame('Burning', 'plain', 0.6) },
  { record: 'potassium-water.summary.1', quote: 'lilac-colored flame', effect: flame('Hydrogen on fire', 'lilac') },
  { record: 'zinc-oxygen.summary.1', quote: 'zinc burns', effect: flame('Burning', 'plain', 0.7) },
  { record: 'zinc-oxygen.summary.1', quote: 'fumes of zinc oxide', effect: { kind: 'smoke', label: 'Fumes' } },
  { record: 'ammonia-hydrogen-chloride.summary.1', quote: 'thick white smoke', effect: { kind: 'smoke', label: 'White smoke' } },
  { record: 'lithium-water.summary.1', quote: 'fizzing', effect: { kind: 'bubbles', label: 'Fizzing' } },
  { record: 'calcium-water.summary.1', quote: 'Bubbles of hydrogen gas', effect: { kind: 'bubbles', label: 'Bubbles' } },
  { record: 'calcium-water.summary.1', quote: 'white precipitate', effect: { kind: 'settle', label: 'A white solid forms' } },
  { record: 'water-splitting.summary.1', quote: 'Bubbles of hydrogen', effect: { kind: 'bubbles', label: 'Bubbles' } },
];

/** The effects a reaction's own verified statements support, with the statement. */
export function effectsFor(r: Reaction): { effects: Effect[]; statement: Fact<string> | null } {
  const effects: Effect[] = [];
  let statement: Fact<string> | null = null;
  for (const f of [...r.summary, ...(r.hazard?.why ?? [])]) {
    if (!isRenderable(f)) continue;
    for (const e of EFFECTS) {
      if (e.record !== f.verification.recordId || !String(f.value).includes(e.quote)) continue;
      effects.push(e.effect);
      statement = f as Fact<string>;
    }
  }
  return { effects, statement };
}
