// A challenge's words, on its card in the journal and above the table while
// it's being tried.

import { BLANK, blanked, clueFact, isClue, type Challenge } from '../content/challenges';
import { parseFormula } from '../data/chemistry';
import { readDiscoveries, waysTo } from '../data/discoveries';
import { findBySymbol } from '../data/elements';
import { isRenderable } from '../data/facts';
import { challengeProgress } from '../data/progress';
import type { ReactionData } from '../data/reactions';
import type { Compound } from '../data/schema';
import { citation, el } from './fact';
import { icon } from './icons';

/** What a compound is made of, from its verified formula. */
function hint(c: Compound, data: ReactionData): HTMLElement | null {
  const formula = isRenderable(c.formula) ? parseFormula(c.formula.value) : null;
  const names = Object.keys(formula ?? {}).map((s) => findBySymbol(s)?.name.toLowerCase());
  if (!names.length || names.includes(undefined)) return null;
  const d = el('details', 'working');
  const p = el('p', undefined, `It’s made of ${new Intl.ListFormat('en-US').format(names as string[])}. `);
  p.append(citation(c.formula.source.url, c.formula.source.via));
  d.append(el('summary', undefined, 'Hint'), p);
  if (!waysTo(c.id, data).some((r) => r.inputs.every((i) => i.startsWith('element:')))) {
    d.append(el('p', undefined, 'You’ll need a compound to start from. They’re under the table.'));
  }
  return d;
}

/** The question, and for a clue its statement, source and hint. Null when a clue's statement is gone: it's left out, not reworded. */
export function challengeText(c: Challenge, data: ReactionData, done: boolean): HTMLElement[] | null {
  if (!isClue(c)) return [el('p', 'goal-ask', c.ask)];
  const compound = data.compounds.get(c.make);
  const fact = compound && clueFact(compound, c.record);
  if (!compound || !fact || !isRenderable(fact) || !isRenderable(compound.name)) return null;
  const statement = String(fact.value);
  const p = el('p', 'statement');
  (done ? statement : blanked(statement, compound.name.value)).split(BLANK).forEach((part, i) => {
    if (i) {
      const gap = el('span', 'blank');
      gap.append(el('span', 'visually-hidden', 'blank'));
      p.append(gap);
    }
    p.append(part);
  });
  p.append(' ', citation(fact.source.url, fact.source.via));
  const more = done ? null : hint(compound, data);
  return [el('p', 'goal-ask', c.ask ?? 'Can you make this?'), p, ...(more ? [more] : [])];
}

/** The challenge being tried, until it's done, stopped or the app reloads. */
let trying: Challenge | null = null;
export const tryChallenge = (c: Challenge) => {
  trying = c;
};

/** The challenge being tried, to show above the table. */
export function challengeStrip(data: ReactionData): HTMLElement | null {
  if (!trying) return null;
  const { have, need } = challengeProgress(trying, readDiscoveries(), data);
  const text = have >= need ? null : challengeText(trying, data, false);
  if (!text) {
    trying = null;
    return null;
  }
  const strip = el('section', 'challenge-strip');
  strip.setAttribute('aria-label', 'Challenge');
  const body = el('div', 'goal-body');
  body.append(...text);
  if (need > 1) body.append(el('p', 'note', `${have} of ${need}`));
  const stop = el('button', 'nav-btn');
  stop.type = 'button';
  stop.append(icon('close'), 'Stop');
  stop.setAttribute('aria-label', 'Stop this challenge');
  stop.addEventListener('click', () => {
    trying = null;
    strip.remove();
  });
  strip.append(body, stop);
  return strip;
}
