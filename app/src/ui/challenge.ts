// A challenge's words, on its card in the journal and above the table while
// it's being tried.

import { BLANK, blanked, clueFact, isClue, type Challenge } from '../content/challenges';
import { parseFormula } from '../data/chemistry';
import { readDiscoveries, waysTo } from '../data/discoveries';
import { isRenderable } from '../data/facts';
import { challengeProgress } from '../data/progress';
import type { ReactionData } from '../data/reactions';
import type { Compound } from '../data/schema';
import { citation, el } from './fact';
import { icon } from './icons';

/** A verified statement with the compound's name blanked out, and its source. */
function statementLine(statement: string, name: string | null, source: { url: string; via?: string }): HTMLElement {
  const p = el('p', 'statement');
  (name === null ? statement : blanked(statement, name)).split(BLANK).forEach((part, i) => {
    if (i) {
      const gap = el('span', 'blank');
      gap.append(el('span', 'visually-hidden', 'blank'));
      p.append(gap);
    }
    p.append(part);
  });
  p.append(' ', citation(source.url, source.via));
  return p;
}

/** Folded until it's tapped: a second statement, and how many elements there are, never which. */
function hint(c: Compound, record: string, data: ReactionData): HTMLElement {
  const d = el('details', 'working');
  d.append(el('summary', undefined, 'Hint'));
  const fact = clueFact(c, record);
  if (fact && isRenderable(fact)) d.append(statementLine(String(fact.value), c.name.value, fact.source));
  const formula = isRenderable(c.formula) ? parseFormula(c.formula.value) : null;
  if (formula) {
    const p = el('p', undefined, `It’s made of ${Object.keys(formula).length} different elements. `);
    p.append(citation(c.formula.source.url, c.formula.source.via));
    d.append(p);
  }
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
  return [
    el('p', 'goal-ask', c.ask ?? 'Can you make this?'),
    statementLine(String(fact.value), done ? null : compound.name.value, fact.source),
    ...(done ? [] : [hint(compound, c.hint, data)]),
  ];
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
