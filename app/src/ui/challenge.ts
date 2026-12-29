// A challenge's words, on its card in the journal and above the table while
// it's being tried.

import { BLANK, blanked, clueFact, isClue, type Challenge } from '../content/challenges';
import { parseFormula } from '../data/chemistry';
import { readDiscoveries, waysTo, type Discoveries } from '../data/discoveries';
import { isRenderable } from '../data/facts';
import { answers, challengeProgress } from '../data/progress';
import type { ReactionData } from '../data/reactions';
import type { Compound, Reaction } from '../data/schema';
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

/** Right or not, as soon as a result opens, in words. `before` is the journal as it was then. */
export function verdict(c: Challenge, found: Reaction[], before: Discoveries, now: Discoveries, data: ReactionData): { right: boolean; done: boolean; title: string; text: string } {
  const right = found.filter((r) => answers(c, r, before, data));
  const { have, need } = challengeProgress(c, now, data);
  if (!right.length) {
    const made = [...new Set(found.flatMap((r) => (r.products ?? []).map((p) => data.compounds.get(p.substance)?.name.value ?? '')))].filter(Boolean);
    const why = !found.length
      ? 'AtomiTron has no reaction for this, so it isn’t the answer.'
      : !isClue(c)
        ? 'That isn’t what the challenge asks for.'
        : made.length
          ? `This makes ${new Intl.ListFormat('en-US', { type: found.length > 1 ? 'disjunction' : 'conjunction' }).format(made)}. The clue is about something else.`
          : 'Nothing is made here.';
    return { right: false, done: false, title: 'Not this one', text: why };
  }
  if (have >= need) return { right: true, done: true, title: 'Correct', text: 'Challenge done.' };
  if (right.every((r) => r.id in before)) return { right: false, done: false, title: 'Already counted', text: `You’ve done it this way before. ${have} of ${need} so far: find a different one.` };
  if (right.some((r) => r.id in now)) return { right: true, done: false, title: 'Correct', text: `That’s ${have} of ${need}. Now find another.` };
  return { right: true, done: false, title: 'Correct', text: need > 1 ? `That’s ${have + 1} of ${need}. Watch it to the end to count it.` : 'Watch it to the end to tick the challenge off.' };
}

/** The verdict on the challenge being tried, for the top of a result page. It updates when the reaction has been watched. */
export function challengeVerdict(found: Reaction[], data: ReactionData, page: HTMLElement): HTMLElement | null {
  const c = trying;
  if (!c) return null;
  const before = readDiscoveries();
  // Finished earlier, and this isn't the answer to it: the challenge is over.
  if (challengeProgress(c, before, data).have >= challengeProgress(c, before, data).need && !found.some((r) => answers(c, r, before, data))) {
    trying = null;
    return null;
  }
  const strip = el('section', 'challenge-strip');
  strip.setAttribute('aria-label', 'Challenge');
  const show = () => {
    const v = verdict(c, found, before, readDiscoveries(), data);
    strip.classList.toggle('right', v.right);
    strip.classList.toggle('wrong', !v.right);
    const mark = el('span', 'goal-mark');
    mark.append(icon(v.right ? 'check' : 'close', 20));
    const head = el('p', 'verdict');
    head.setAttribute('role', 'status');
    head.append(el('strong', undefined, v.title), ` ${v.text}`);
    const body = el('div', 'goal-body');
    body.append(head, ...(challengeText(c, data, v.right) ?? []));
    strip.replaceChildren(mark, body);
    if (v.right && !v.done && !v.text.includes('find another')) return; // still playing
    const next = el('a', 'nav-btn', v.done ? 'More challenges' : v.right ? 'Keep going' : 'Try again');
    next.href = v.done ? '#/journal/challenges' : '#/table';
    body.append(next);
  };
  show();
  page.addEventListener('watched', show);
  return strip;
}
