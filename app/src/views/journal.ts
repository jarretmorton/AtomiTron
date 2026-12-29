// The discovery journal (spec 3.4): the compounds made on this device, the
// optional challenges, and the badges. A compound's page is built from the
// same verified facts, with the same citations, as on its result page. What's
// still to find is counted, never named.

import { BLANK, CHALLENGES, blanked, clueFact, isClue, type Challenge } from '../content/challenges';
import { parseFormula } from '../data/chemistry';
import { compoundsMade, makeable, readDiscoveries, type Discoveries } from '../data/discoveries';
import { findBySymbol } from '../data/elements';
import { isRenderable } from '../data/facts';
import { badges, challengeProgress, earned } from '../data/progress';
import { loadReactions, resultHref, type ReactionData } from '../data/reactions';
import type { Compound } from '../data/schema';
import { citation, el } from '../ui/fact';
import { icon } from '../ui/icons';
import { formulaNode } from '../ui/visuals';
import { substanceCard } from './combine';

const TABS = [
  { key: '', name: 'Compounds' },
  { key: 'challenges', name: 'Challenges' },
  { key: 'badges', name: 'Badges' },
] as const;

/** "Tue, Dec 29, 2026" from the stored day, which has no time zone. */
function dayText(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

const waysTo = (id: string, data: ReactionData) => data.reactions.filter((r) => compoundsMade(r, data).some((c) => c.id === id));

function resultLinks(id: string, seen: Discoveries, data: ReactionData): HTMLElement {
  // The ways already seen. A compound from before combinations were kept shows one way.
  const all = waysTo(id, data);
  const known = all.filter((r) => r.id in seen);
  const list = el('div', 'chip-list');
  for (const r of known.length ? known : all.slice(0, 1)) {
    const a = el('a', 'chip', r.title);
    a.href = resultHref(r, data);
    list.append(a);
  }
  return list;
}

// ---- Compounds ------------------------------------------------------------------------

function compoundEntry(c: Compound, seen: Discoveries, data: ReactionData): HTMLElement {
  const d = el('details', 'layer');
  const s = el('summary');
  const name = el('span');
  name.append(formulaNode(isRenderable(c.formula) ? c.formula.value : '?'), ' ', el('span', 'journal-name', c.name.value));
  s.append(name, icon('toggle', 20));
  d.append(s);
  let built = false;
  d.addEventListener('toggle', () => {
    if (built || !d.open) return;
    built = true;
    d.append(substanceCard(c, false), el('h4', undefined, 'Make it again'), resultLinks(c.id, seen, data));
  });
  return d;
}

function compoundsTab(seen: Discoveries, data: ReactionData): HTMLElement[] {
  const all = makeable(data);
  const made = all.filter((c) => c.id in seen);
  if (!made.length) {
    const p = el('p', undefined, 'Nothing here yet. Press and hold an element on the table, tap one marked +, and watch to the end. What it makes is kept here.');
    const a = el('a', 'nav-btn', 'Open the table');
    a.href = '#/table';
    return [p, a];
  }
  const out: HTMLElement[] = [el('p', 'note', `${made.length} of ${all.length} compounds made.`)];
  for (const day of [...new Set(made.map((c) => seen[c.id]!))].sort().reverse()) {
    out.push(el('h2', 'journal-day', dayText(day)), ...made.filter((c) => seen[c.id] === day).map((c) => compoundEntry(c, seen, data)));
  }
  const keep = el('p', 'note journal-end', 'The journal is kept only on this device. ');
  const a = el('a', undefined, 'Back it up in Settings');
  a.href = '#/settings';
  keep.append(a, '.');
  return [...out, keep];
}

// ---- Challenges -----------------------------------------------------------------------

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

function challengeCard(c: Challenge, seen: Discoveries, data: ReactionData): HTMLElement | null {
  const { have, need } = challengeProgress(c, seen, data);
  const done = have >= need;
  const card = el('li', `goal${done ? ' done' : ''}`);
  const body = el('div', 'goal-body');
  if (!isClue(c)) {
    body.append(el('p', 'goal-ask', c.ask));
    if (!done && need > 1) body.append(el('p', 'note', `${have} of ${need}`));
  } else {
    const compound = data.compounds.get(c.make);
    const fact = compound && clueFact(compound, c.record);
    // A clue whose statement is gone is left out, not reworded.
    if (!compound || !fact || !isRenderable(fact) || !isRenderable(compound.name)) return null;
    const statement = String(fact.value);
    body.append(el('p', 'goal-ask', c.ask ?? 'Can you make this?'));
    const p = el('p', 'statement');
    const shown = done ? statement : blanked(statement, compound.name.value);
    shown.split(BLANK).forEach((part, i) => {
      if (i) {
        const gap = el('span', 'blank');
        gap.append(el('span', 'visually-hidden', 'blank'));
        p.append(gap);
      }
      p.append(part);
    });
    p.append(' ', citation(fact.source.url, fact.source.via));
    body.append(p);
    if (done) body.append(resultLinks(c.make, seen, data));
    else body.append(hint(compound, data) ?? '');
  }
  const mark = el('span', 'goal-mark');
  if (done) mark.append(icon('check', 20), el('span', 'visually-hidden', 'Done'));
  card.append(mark, body);
  return card;
}

function challengesTab(seen: Discoveries, data: ReactionData): HTMLElement[] {
  const out: HTMLElement[] = [el('p', 'note', 'Try any of these, in any order. They’re for AtomiTron only, never for real life: many of these reactions are dangerous.')];
  const cards = CHALLENGES.map((c) => challengeCard(c, seen, data)).filter((x): x is HTMLElement => x !== null);
  for (const [title, done] of [['To do', false], ['Done', true]] as const) {
    const list = cards.filter((x) => x.classList.contains('done') === done);
    if (!list.length) continue;
    const ul = el('ul', 'goals');
    ul.append(...list);
    out.push(el('h2', undefined, `${title} (${list.length})`), ul);
  }
  return out;
}

// ---- Badges ---------------------------------------------------------------------------

function badgesTab(seen: Discoveries, data: ReactionData): HTMLElement[] {
  const all = badges(seen, data);
  const ul = el('ul', 'badge-grid');
  for (const b of all) {
    const got = earned(b);
    const li = el('li', `badge-card${got ? ' done' : ''}`);
    const mark = el('span', 'badge-mark');
    mark.append(icon('star', 24));
    li.append(mark, el('strong', undefined, b.name), el('span', 'fact-note', b.how), el('span', 'badge-state', got ? 'Earned' : `${b.have} of ${b.need}`));
    ul.append(li);
  }
  return [el('p', 'note', `${all.filter(earned).length} of ${all.length} badges earned.`), ul];
}

export function journalView(tab = ''): HTMLElement {
  const section = el('section', 'journal-view');
  const current = TABS.find((t) => t.key === tab) ?? TABS[0];
  const nav = el('nav', 'unit-picker journal-tabs');
  nav.setAttribute('aria-label', 'Journal');
  for (const t of TABS) {
    const a = el('a', 'unit-btn', t.name);
    a.href = t.key ? `#/journal/${t.key}` : '#/journal';
    if (t === current) a.setAttribute('aria-current', 'page');
    nav.append(a);
  }
  const body = el('div');
  body.append(el('p', 'loading', 'Loading…'));
  section.append(el('h1', undefined, 'Journal'), nav, body);
  loadReactions()
    .then((data) => {
      const seen = readDiscoveries();
      const build = { '': compoundsTab, challenges: challengesTab, badges: badgesTab }[current.key];
      body.replaceChildren(...build(seen, data));
    })
    .catch(() => body.replaceChildren(el('p', 'error', 'Couldn’t load the reactions. Check the connection and try again.')));
  return section;
}
