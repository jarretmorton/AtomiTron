// The discovery journal (spec 3.4): the compounds made on this device, the
// optional challenges, and the badges. A compound's page is built from the
// same verified facts, with the same citations, as on its result page. What's
// still to find is counted, never named.

import { CHALLENGES, isClue, type Challenge } from '../content/challenges';
import { makeable, readDiscoveries, waysTo, type Discoveries } from '../data/discoveries';
import { isRenderable } from '../data/facts';
import { badges, challengeProgress, earned } from '../data/progress';
import { loadReactions, resultHref, type ReactionData } from '../data/reactions';
import type { Compound } from '../data/schema';
import { challengeText, tryChallenge } from '../ui/challenge';
import { el } from '../ui/fact';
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

function challengeCard(c: Challenge, seen: Discoveries, data: ReactionData): HTMLElement | null {
  const { have, need } = challengeProgress(c, seen, data);
  const done = have >= need;
  const text = challengeText(c, data, done);
  if (!text) return null;
  const card = el('li', `goal${done ? ' done' : ''}`);
  const body = el('div', 'goal-body');
  body.append(...text);
  if (!done && need > 1) body.append(el('p', 'note', `${have} of ${need}`));
  if (done && isClue(c)) body.append(resultLinks(c.make, seen, data));
  if (!done) {
    const go = el('a', 'nav-btn goal-go', 'Try it');
    go.href = '#/table';
    go.addEventListener('click', () => tryChallenge(c));
    body.append(go);
  }
  const mark = el('span', 'goal-mark');
  if (done) mark.append(icon('check', 20), el('span', 'visually-hidden', 'Done'));
  card.append(mark, body);
  return card;
}

function challengesTab(seen: Discoveries, data: ReactionData): HTMLElement[] {
  const out: HTMLElement[] = [el('p', 'note', 'Tap Try it to open the table with the challenge at the top. It ticks itself off once the right reaction has played to its end. These are for AtomiTron only, never for real life: many of these reactions are dangerous.')];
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
