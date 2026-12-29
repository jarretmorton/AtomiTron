// The periodic table (spec 3.1). Tiles are placed by their verified period and
// group, and colored by verified classification (metal, semi-metal,
// non-metal). Each class also has its own shape, so color never carries the
// meaning alone. Predicted classifications get a dashed border. Tiles keep a
// 44 pt minimum, so in portrait on an iPad mini the table scrolls sideways
// inside its frame.
//
// Combining starts here too (spec 3.3). A tap opens an element's page; press
// and hold picks it instead. While something is picked, taps pick, what can be
// added is marked +, and a bar under the page shows the selection and, once
// it's complete, a short result (combine.ts has the full one). The element
// page's Combine button is the way in without a long press.

import { ELEMENTS, type IndexRow } from '../data/elements';
import { findEntries, loadReactions, partnersOf, pick, pickables, type Pickable, type ReactionData } from '../data/reactions';
import type { EntityId } from '../data/schema';
import { el } from '../ui/fact';
import { icon } from '../ui/icons';
import { formulaNode } from '../ui/visuals';
import { equation, hazardBox, statements } from './combine';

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

/** What's picked, kept while looking at a full result or an element page. */
let selection: EntityId[] = [];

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

  const start = picked && ELEMENTS.find((e) => e.symbol === picked);
  if (start) {
    selection = [idOf(start)];
    // The pick is made: a reload, or Back to here, shouldn't make it again.
    history.replaceState(null, '', '#/table');
  }

  let data: ReactionData | null = null;
  let failed = false;
  let items = new Map<string, Pickable>();
  /** Whether the bar shows the result, not only the selection. */
  let open = selection.length > 1;

  const hint = el('p', 'table-hint');
  const compounds = el('div', 'chip-list');
  const compoundsHead = el('h2', undefined, 'Compounds');
  compoundsHead.hidden = true;
  const bar = el('div', 'pick-bar');
  bar.tabIndex = -1;
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Picked');
  const tiles = new Map<string, HTMLElement>();

  const select = (next: EntityId[], show = next.length > 1) => {
    selection = next;
    open = show;
    refresh();
    // The bar can cover what was just picked.
    const last = next.at(-1);
    if (last) tiles.get(last)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const toggle = (id: EntityId) => select(data ? pick(selection, id, data) : [id]);

  const nameFor = (id: EntityId) => items.get(id)?.name ?? ELEMENTS.find((e) => idOf(e) === id)?.name.toLowerCase() ?? '';
  const chip = (id: EntityId, onTap: () => void) => {
    const b = el('button', 'chip');
    b.type = 'button';
    b.append(formulaNode(items.get(id)?.formula ?? id.replace('element:', '')), el('span', 'chip-name', nameFor(id)));
    b.addEventListener('click', onTap);
    return b;
  };
  const button = (text: string, cls: string, onTap: () => void) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onTap);
    return b;
  };

  /** The short result: hazard first, what happens, and where to go next. */
  const result = (d: ReactionData): HTMLElement[] => {
    const found = findEntries(selection, d);
    const out = found.map((r) => {
      const box = el('section', 'pick-result');
      const head = el('div', 'pick-result-head');
      head.append(el('h2', undefined, r.title));
      if (r.kind === 'reaction') head.append(equation(r, d));
      const body = el('div', 'pick-result-body');
      const text = el('div');
      for (const part of [statements(r.summary), statements(r.whyNot)]) if (part) text.append(part);
      const hazard = hazardBox(r);
      if (hazard) body.append(hazard);
      body.append(text);
      box.append(head, body);
      return box;
    });
    const actions = el('div', 'pick-row');
    const full = el('a', 'primary-btn', 'See the full result');
    full.href = `#/combine/${selection.map((id) => encodeURIComponent(items.get(id)!.token)).join('+')}`;
    actions.append(full);
    // What was made can go straight into the next combination.
    const made = found.flatMap((r) => (r.products ?? []).map((s) => d.compounds.get(s.substance)?.element ?? s.substance));
    const next = [...new Set(made)].filter((id) => items.has(id) && !selection.includes(id));
    if (next.length) actions.append(el('span', 'hint-label', 'Keep going with'), ...next.map((id) => chip(id, () => select([id]))));
    return [...out, actions];
  };

  const refresh = () => {
    const picking = selection.length > 0;
    const found = data ? findEntries(selection, data) : [];
    const partners = data && !(open && found.length) ? partnersOf(selection, data) : [];
    hint.textContent = picking
      ? partners.length
        ? 'Tap something marked + to combine it.'
        : 'Tap another element to start over with it, or Clear to go back to opening pages.'
      : 'Tap an element to open its page. Press and hold one to combine it.';

    section.classList.toggle('picking', picking);
    for (const [id, t] of tiles) {
      const on = selection.includes(id as EntityId);
      const lit = partners.includes(id as EntityId);
      t.classList.toggle('picked-one', on);
      t.classList.toggle('partner', lit);
      const label = t.dataset.label!;
      t.setAttribute('aria-label', lit ? `${label}, can be combined` : label);
      if (picking) t.setAttribute('aria-pressed', String(on));
      else t.removeAttribute('aria-pressed');
      if (t instanceof HTMLAnchorElement) {
        if (picking) t.setAttribute('role', 'button');
        else t.removeAttribute('role');
        t.querySelector('.tile-shape')!.textContent = lit ? '+' : t.dataset.shape!;
      }
    }

    const hadFocus = bar.contains(document.activeElement);
    bar.replaceChildren();
    if (!picking) {
      bar.remove();
      if (hadFocus) section.closest<HTMLElement>('#view')?.focus({ preventScroll: true });
      return;
    }
    const inner = el('div', 'pick-bar-inner');
    const top = el('div', 'pick-row');
    for (const id of selection) {
      const c = chip(id, () => select(selection.filter((x) => x !== id)));
      c.classList.add('selected');
      c.setAttribute('aria-label', `Remove ${nameFor(id)}`);
      const x = el('span', 'chip-x');
      x.append(icon('close', 12));
      c.append(x);
      top.append(c);
    }
    top.append(el('span', 'nav-spacer'));
    for (const id of selection) {
      if (!id.startsWith('element:')) continue;
      const a = el('a', 'nav-btn', `Open ${nameFor(id)}`);
      a.href = `#/element/${id.slice('element:'.length)}`;
      top.append(a);
    }
    top.append(button('Clear', 'nav-btn', () => select([])));
    inner.append(top);

    if (!data) inner.append(el('p', 'pick-note', failed ? 'Couldn’t load the reactions. Check the connection and try again.' : 'Loading reactions…'));
    else if (open && found.length) inner.append(...result(data));
    else {
      const row = el('div', 'pick-row');
      if (partners.length) {
        row.append(el('span', 'hint-label', 'Combine with'), ...partners.map((id) => chip(id, () => toggle(id))));
      } else if (!found.length) {
        row.append(el('span', 'hint-label', `AtomiTron has no checked combinations with ${nameFor(selection[0]!)} yet. That doesn’t mean nothing happens.`));
      }
      inner.append(row);
      // One substance on its own can have an entry too: it breaks down.
      if (found.length) inner.append(button(found[0]!.title, 'primary-btn', () => select(selection, true)));
    }
    bar.append(inner);
    if (!bar.isConnected) document.getElementById('dock')?.replaceChildren(bar);
    bar.scrollTop = 0;
    if (hadFocus) bar.focus({ preventScroll: true });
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
    pressAndHold(a, () => select([id]), () => {
      if (!selection.length) return false;
      toggle(id);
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
      const all = pickables(d);
      items = new Map(all.map((p) => [p.id, p]));
      for (const p of all.filter((x) => !x.isElement)) {
        const b = chip(p.id, () => toggle(p.id));
        b.dataset.label = `${p.name}, ${p.formula}`;
        tiles.set(p.id, b);
        compounds.append(b);
      }
      compoundsHead.hidden = false;
    })
    .catch(() => {
      failed = true;
    })
    .finally(() => {
      if (section.isConnected) refresh();
    });
  return section;
}
