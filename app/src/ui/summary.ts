// The cards around the reaction stage: what goes in, the energy, and what
// comes out with a model to turn. They fill and empty with the stage's own
// time, so dragging it back empties them again, and at the end they stay.
// Everything on them is a verified fact, or an amount from the equation.

import { isRange, isRenderable } from '../data/facts';
import type { ReactionData } from '../data/reactions';
import type { Compound, Reaction } from '../data/schema';
import { citation, el } from './fact';
import { num } from './format';
import { icon } from './icons';
import { crystal3d, formulaNode, molecule3d, pubchemDrawing } from './visuals';

type Side = Reaction['reactants'];

const nameOf = (c: Compound) => (isRenderable(c.name) ? c.name.value : '');

function amounts(side: Side, data: ReactionData): HTMLElement[] {
  return (side ?? []).flatMap((s) => {
    const c = data.compounds.get(s.substance);
    if (!c || !isRenderable(c.formula)) return [];
    const row = el('p', 'sum-row');
    const formula = el('strong');
    formula.append(`${s.coefficient} `, formulaNode(c.formula.value));
    row.append(formula, el('span', undefined, nameOf(c)));
    return [row];
  });
}

function energyLines(r: Reaction, scale: number): { lines: HTMLElement[]; bar?: { fill: HTMLElement; full: number } } {
  const h = r.energy?.enthalpy;
  if (!h || !isRenderable(h)) return { lines: [el('p', 'fact-note', r.energy?.unavailable ?? 'No checked value yet.')] };
  const v = h.value as number | { min: number; max: number };
  const [low, high] = isRange(v) ? [Math.abs(v.min), Math.abs(v.max)].sort((a, b) => a - b) as [number, number] : [Math.abs(v), Math.abs(v)];
  const inward = (isRange(v) ? v.min : v) > 0;
  const line = el('p', 'sum-energy');
  line.append(icon(inward ? 'energyIn' : 'energyOut', 24), `${low === high ? num(low) : `${num(low)} to ${num(high)}`} kJ ${inward ? 'taken in' : 'given out'}`);
  const track = el('div', 'sum-bar');
  const fill = el('i');
  track.append(fill);
  const note = el('p', 'fact-note', 'The bar compares it with the most energetic reaction in AtomiTron. ');
  note.append(citation(h.source.url, h.source.via));
  return { lines: [line, track, note], bar: { fill, full: Math.max(2, (100 * high) / scale) } };
}

/** A 3D model where there is one, else PubChem's drawing. */
function structure(c: Compound): HTMLElement {
  const solid = molecule3d(c) ?? crystal3d(c);
  if (solid) return solid;
  const box = el('div');
  box.append(pubchemDrawing(c), el('p', 'fact-note', 'There is no 3D model of this one here.'));
  return box;
}

/** The new compounds' structures, with a button each when there is more than one. */
function structures(r: Reaction, data: ReactionData): HTMLElement[] {
  const made = (r.products ?? []).flatMap((s) => data.compounds.get(s.substance) ?? []).filter((c) => !c.element);
  if (!made.length) return [];
  const box = el('div', 'sum-model');
  const show = (c: Compound) => box.replaceChildren(structure(c));
  show(made[0]!);
  if (made.length === 1) return [box];
  const row = el('div', 'sum-which');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Which one to look at');
  const buttons = made.map((c) => {
    const b = el('button', 'chip', nameOf(c));
    b.type = 'button';
    b.addEventListener('click', () => {
      show(c);
      press(b);
    });
    return b;
  });
  const press = (on: HTMLElement) =>
    buttons.forEach((b) => {
      b.setAttribute('aria-pressed', String(b === on));
      b.classList.toggle('selected', b === on);
    });
  press(buttons[0]!);
  row.append(...buttons);
  return [row, box];
}

export interface Step {
  from: number;
  to: number;
  node: HTMLElement;
}

/** Lines that arrive one after the other between two times. */
export function inTurn(nodes: HTMLElement[], from: number, to: number): Step[] {
  const each = (to - from) / nodes.length;
  return nodes.map((node, i) => ({ node, from: from + i * each, to: from + (i + 1) * each }));
}

const ramp = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));

export function summaryCards(r: Reaction, data: ReactionData, scale: number): { cards: HTMLElement[]; at: (t: number) => void } {
  const steps: Step[] = [];
  const card = (area: string, title: string, lines: HTMLElement[], from: number, to: number) => {
    const box = el('section', `sum-card ${area}`);
    box.append(el('h3', undefined, title), ...lines);
    steps.push(...inTurn(lines, from, to));
    return box;
  };
  const energy = energyLines(r, scale);
  const cards = [
    card('sum-in', 'Start with', amounts(r.reactants, data), 0.02, 0.22),
    card('sum-kj', 'Energy', energy.lines, 0.46, 0.6),
    card('sum-out', 'You get', [...amounts(r.products, data), ...structures(r, data)], 0.76, 0.97),
  ];
  return {
    cards,
    at(t) {
      for (const { node, from, to } of steps) {
        const p = ramp(t, from, to);
        node.style.opacity = String(p);
        node.style.visibility = p ? 'visible' : 'hidden'; // out of reach while it can't be seen
      }
      if (energy.bar) energy.bar.fill.style.width = `${energy.bar.full * ramp(t, 0.5, 0.74)}%`;
      for (const c of cards) c.classList.toggle('on', steps.some((s) => s.node.parentElement === c && t > s.from));
    },
  };
}
