// The periodic table (spec 3.1). Tiles are placed by their verified period and
// group, and colored by verified classification (metal, semi-metal,
// non-metal). Each class also has its own shape, so color never carries the
// meaning alone. Predicted classifications get a dashed border. Tiles keep a
// 44 pt minimum, so in portrait on an iPad mini the table scrolls sideways
// inside its frame.
//
// Combining starts here too (spec 3.3). A tap opens an element's page; press
// and hold picks it instead, and what it can be combined with is marked +. A
// tap on one of those opens the result (combine.ts). The pick is in the
// address (#/table/Na), so Back from a result returns to it, and the element
// page's Combine button is the way in without a long press.

import { ELEMENTS, type IndexRow } from '../data/elements';
import { findEntries, loadReactions, partnersOf, pickables, type Pickable, type ReactionData } from '../data/reactions';
import type { EntityId } from '../data/schema';
import { challengeStrip } from '../ui/challenge';
import { el } from '../ui/fact';
import { formulaNode } from '../ui/visuals';

export const CLASSES = {
  Metal: { key: 'metal', shape: '●', label: 'Metal' },
  'Semi-metal': { key: 'semimetal', shape: '◆', label: 'Semi-metal' },
  'Non-metal': { key: 'nonmetal', shape: '▲', label: 'Non-metal' },
} as const;
const UNCLASSIFIED = { key: 'unclassified', shape: '○', label: 'Not classified' } as const;

function classOf(row: IndexRow) {
  return row.classification ? CLASSES[row.classification] : UNCLASSIFIED;
}

/** Grid position: groups 1 to 18 in rows 1 to 7, f-block in rows 9 and 10. */
function position(row: IndexRow, fIndex: Map<number, number>): { col: number; row: number } {
  if (row.group !== null) return { col: row.group, row: row.period };
  return { col: 3 + fIndex.get(row.z)!, row: row.period + 3 };
}

const HOLD_MS = 450;
/** A finger that moves this far is swiping the table, not holding a tile. */
const HOLD_SLOP = 10;

const idOf = (row: IndexRow): EntityId => `element:${row.symbol}`;

function tile(row: IndexRow, fIndex: Map<number, number>): HTMLAnchorElement {
  const cls = classOf(row);
  const a = el('a', `tile ${cls.key}${row.predicted ? ' predicted' : ''}`);
  a.href = `#/element/${row.symbol}`;
  const { col, row: r } = position(row, fIndex);
  a.style.gridColumn = String(col);
  a.style.gridRow = String(r);
  a.setAttribute('aria-label', `${row.name}, ${row.z}, ${cls.label}${row.predicted ? ' (predicted)' : ''}`);
  a.append(
    el('span', 'tile-z', String(row.z)),
    el('span', 'tile-shape', cls.shape),
    el('span', 'tile-symbol', row.symbol),
    el('span', 'tile-name', row.name),
  );
  return a;
}

function legend(): HTMLElement {
  const ul = el('ul', 'table-legend');
  for (const c of [...Object.values(CLASSES), UNCLASSIFIED]) {
    const li = el('li', `legend-item ${c.key}`);
    li.append(el('span', 'legend-swatch', c.shape), ` ${c.label}`);
    ul.append(li);
  }
  const li = el('li', 'legend-item predicted-key');
  li.append(el('span', 'legend-swatch dashed', ''), ' Dashed border: predicted, never made in visible amounts');
  ul.append(li);
  return ul;
}

/** Calls `held` after a press and hold, and `tapped` for a click while picking. */
function pressAndHold(a: HTMLAnchorElement, held: () => void, tapped: () => boolean): void {
  let timer = 0;
  let wasHeld = false;
  let touch = false;
  let x = 0;
  let y = 0;
  const stop = () => clearTimeout(timer);
  a.draggable = false; // or a mouse press starts dragging the link
  a.addEventListener('pointerdown', (e) => {
    stop();
    wasHeld = false;
    touch = e.pointerType !== 'mouse';
    if (e.button !== 0 || !e.isPrimary) return;
    [x, y] = [e.clientX, e.clientY];
    timer = window.setTimeout(() => {
      wasHeld = true;
      held();
    }, HOLD_MS);
  });
  a.addEventListener('pointermove', (e) => {
    if (Math.hypot(e.clientX - x, e.clientY - y) > HOLD_SLOP) stop();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) a.addEventListener(type, stop);
  // A long touch would open the browser's own link menu (Safari's is turned off in the CSS).
  a.addEventListener('contextmenu', (e) => {
    if (touch) e.preventDefault();
  });
  a.addEventListener('click', (e) => {
    if (wasHeld) {
      wasHeld = false; // letting go after a hold
      e.preventDefault();
    } else if (!e.metaKey && !e.ctrlKey && !e.shiftKey && tapped()) e.preventDefault();
  });
  // While picking, a tile is a button, so Space works too.
  a.addEventListener('keydown', (e) => {
    if (e.key === ' ' && tapped()) e.preventDefault();
  });
}

export function tableView(picked?: string): HTMLElement {
  const section = el('section', 'table-view');
  section.append(el('h1', 'visually-hidden', 'Periodic table'));

  // f-block elements fill rows 9 and 10 in atomic-number order.
  const fIndex = new Map<number, number>();
  for (const period of [6, 7]) {
    ELEMENTS.filter((e) => e.group === null && e.period === period).forEach((e, i) => fIndex.set(e.z, i));
  }

  const start = ELEMENTS.find((e) => e.symbol === picked);
  /** What's picked: at most one, because the second one opens the result. */
  let selected: EntityId | null = start ? idOf(start) : null;
  let data: ReactionData | null = null;
  let failed = false;
  let items = new Map<string, Pickable>();
  const tiles = new Map<string, HTMLElement>();

  const hint = el('div', 'table-hint');
  hint.setAttribute('aria-live', 'polite');
  const compounds = el('div', 'chip-list');
  const compoundsHead = el('h2', undefined, 'Compounds');
  compoundsHead.hidden = true;

  const nameFor = (id: EntityId) => items.get(id)?.name ?? ELEMENTS.find((e) => idOf(e) === id)?.name.toLowerCase() ?? '';
  const tokenFor = (id: EntityId) => encodeURIComponent(items.get(id)?.token ?? id.replace('element:', ''));
  const showResult = (...ids: EntityId[]) => {
    location.hash = `#/combine/${ids.map(tokenFor).join('+')}`;
  };

  const select = (id: EntityId | null) => {
    selected = id;
    history.replaceState(null, '', id ? `#/table/${tokenFor(id)}` : '#/table');
    refresh();
  };
  /** A tap while picking, or on a compound: a partner opens the result, the picked one is put back, and anything else is picked instead. */
  const tap = (id: EntityId) => {
    if (id === selected) select(null);
    else if (selected && data && partnersOf([selected], data).includes(id)) showResult(selected, id);
    // A compound that only breaks down has nothing to wait for.
    else if (data && !partnersOf([id], data).length && findEntries([id], data).length) showResult(id);
    else select(id);
  };

  const inFrame = (id: string, scroll: number) => {
    const t = tiles.get(id);
    if (!(t instanceof HTMLAnchorElement)) return true; // compounds aren't in the frame
    const x = t.offsetLeft - frame.offsetLeft - scroll;
    return x >= 0 && x + t.offsetWidth <= frame.clientWidth;
  };
  /** Partners the frame has scrolled out of view, on a screen too narrow for the table. */
  const hiddenOf = (partners: EntityId[]) => partners.filter((id) => !inFrame(id, frame.scrollLeft));

  /** Coming from an element page, nothing has been swiped yet: start where the most partners show. */
  const showPartners = () => {
    if (!data || !selected) return;
    const partners = partnersOf([selected], data);
    const max = frame.scrollWidth - frame.clientWidth;
    let best = { at: 0, score: -1 };
    for (let at = 0; at <= max; at += Math.max(1, Math.min(20, max - at))) {
      const score = 2 * partners.filter((id) => inFrame(id, at)).length + Number(inFrame(selected, at));
      if (score > best.score) best = { at, score };
      if (at === max) break;
    }
    frame.scrollLeft = best.at;
  };

  const refresh = () => {
    const partners = data && selected ? partnersOf([selected], data) : [];
    section.classList.toggle('picking', selected !== null);
    for (const [id, t] of tiles) {
      const on = id === selected;
      const lit = partners.includes(id as EntityId);
      t.classList.toggle('picked-one', on);
      t.classList.toggle('partner', lit);
      const label = t.dataset.label!;
      t.setAttribute('aria-label', lit ? `${label}, can be combined` : label);
      if (selected) t.setAttribute('aria-pressed', String(on));
      else t.removeAttribute('aria-pressed');
      if (t instanceof HTMLAnchorElement) {
        if (selected) t.setAttribute('role', 'button');
        else t.removeAttribute('role');
        t.querySelector('.tile-shape')!.textContent = lit ? '+' : t.dataset.shape!;
      }
    }

    if (!selected) {
      hint.replaceChildren(el('span', undefined, 'Tap an element to open its page. Press and hold one to combine it.'));
      return;
    }
    const name = nameFor(selected);
    const text = !data
      ? failed
        ? 'Couldn’t load the reactions. Check the connection and try again.'
        : 'Loading reactions…'
      : partners.length
        ? `Tap something marked + to combine it with ${name}.${hiddenOf(partners).length ? ' Swipe for more.' : ''}`
        : `AtomiTron has no checked combinations with ${name} yet. That doesn’t mean nothing happens.`;
    hint.replaceChildren(el('span', undefined, text));
    // One substance on its own can have an entry too: it breaks down.
    const alone = data ? findEntries([selected], data)[0] : undefined;
    if (alone) {
      const a = el('a', 'nav-btn', alone.title);
      a.href = `#/combine/${tokenFor(selected)}`;
      hint.append(a);
    }
    const clear = el('button', 'nav-btn', 'Clear');
    clear.type = 'button';
    clear.addEventListener('click', () => {
      select(null);
      frame.focus({ preventScroll: true });
    });
    hint.append(clear);
  };

  const frame = el('div', 'table-frame');
  frame.tabIndex = 0;
  frame.setAttribute('role', 'region');
  frame.setAttribute('aria-label', 'Periodic table, scrolls sideways');
  const grid = el('div', 'ptable');
  for (const row of ELEMENTS) {
    const a = tile(row, fIndex);
    const id = idOf(row);
    a.dataset.label = a.getAttribute('aria-label')!;
    a.dataset.shape = classOf(row).shape;
    pressAndHold(a, () => select(id), () => {
      if (!selected) return false;
      tap(id);
      return true;
    });
    tiles.set(id, a);
    grid.append(a);
  }
  frame.append(grid);
  section.append(hint, frame, el('p', 'swipe-hint', 'Swipe the table sideways to see all 18 columns.'), legend(), el('p', 'table-note',
    'Colors and shapes show how each element is classified, from Jefferson Lab via PubChem. Tap an element for the source.'), compoundsHead, compounds);

  refresh();
  loadReactions()
    .then((d) => {
      data = d;
      const strip = challengeStrip(d);
      if (strip) hint.before(strip);
      const all = pickables(d);
      items = new Map(all.map((p) => [p.id, p]));
      for (const p of all.filter((x) => !x.isElement)) {
        const b = el('button', 'chip');
        b.type = 'button';
        b.append(formulaNode(p.formula), el('span', 'chip-name', p.name));
        b.addEventListener('click', () => tap(p.id));
        b.dataset.label = `${p.name}, ${p.formula}`;
        tiles.set(p.id, b);
        compounds.append(b);
      }
      compoundsHead.hidden = false;
      // A compound in the address is only known now.
      selected ??= all.find((p) => p.token === picked)?.id ?? null;
    })
    .catch(() => {
      failed = true;
    })
    .finally(() => {
      if (picked) showPartners();
      refresh();
    });
  return section;
}
