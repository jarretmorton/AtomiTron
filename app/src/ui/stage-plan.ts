// Where every atom starts and ends on the reaction stage, worked out from a
// balanced equation. Pure, so the tests run it on every real reaction. A
// substance with a PubChem model keeps that model's shape and bonds. Any
// other one (a metal, a salt) is drawn as its formula's atoms side by side,
// with no lines, because no molecule or bond is being claimed.

import { facing, type Vec } from './model3d';

export interface Shape {
  atoms: { symbol: string; x: number; y: number; /** Toward the viewer. */ z: number }[];
  bonds: { a: number; b: number; order: number }[];
  /** Distance from the centre to the furthest edge. */
  r: number;
  fromModel: boolean;
}

export interface Placed {
  symbol: string;
  x: number;
  y: number;
  z: number;
}

export interface StagePlan {
  /** Same length and order: atom i goes from start[i] to end[i]. */
  start: Placed[];
  end: Placed[];
  /** Which reactant each atom comes from: 0 enters from the left, others from the right. */
  side: number[];
  startBonds: Shape['bonds'];
  endBonds: Shape['bonds'];
  scale: number;
}

export const WORLD = { w: 760, h: 380 };
const PX_PER_ANGSTROM = 62;
export const ballRadius = (symbol: string) => (symbol === 'H' ? 17 : 25);

const extent = (atoms: Shape['atoms']) => Math.max(...atoms.map((a) => Math.hypot(a.x, a.y) + ballRadius(a.symbol)));

export function modelShape(m: { atoms: { symbol: string; x: number; y: number; z: number }[]; bonds: Shape['bonds'] }): Shape {
  const c = (['x', 'y', 'z'] as const).map((k) => m.atoms.reduce((s, a) => s + a[k], 0) / m.atoms.length);
  const flat = facing(m.atoms.map((a) => [a.x - c[0]!, a.y - c[1]!, a.z - c[2]!] as Vec));
  // A flat molecule faces the viewer. One with depth is turned a little, so
  // its back atoms show beside the front ones.
  const turn = flat.some((p) => Math.abs(p[2]) > 0.3) ? 0.32 : 0;
  const [c1, s1] = [Math.cos(turn), Math.sin(turn)];
  const atoms = m.atoms.map((a, i) => {
    const [x, y, z] = flat[i]!;
    const x1 = x * c1 + z * s1;
    const z1 = z * c1 - x * s1;
    return { symbol: a.symbol, x: x1 * PX_PER_ANGSTROM, y: -(y * c1 - z1 * s1) * PX_PER_ANGSTROM, z: y * s1 + z1 * c1 };
  });
  return { atoms, bonds: m.bonds, r: extent(atoms), fromModel: true };
}

/** A formula's atoms side by side: a short row, or one in the middle with the rest around it. */
export function clusterShape(formula: Record<string, number>): Shape {
  const parts = Object.entries(formula);
  const total = parts.reduce((s, [, n]) => s + n, 0);
  let symbols: string[] = [];
  const single = parts.find(([, n]) => n === 1);
  if (total === 3 && parts.length === 2 && single) {
    const other = parts.find(([s]) => s !== single[0])![0];
    symbols = [other, single[0], other];
  } else {
    // Take one of each in turn, so like atoms don't bunch together.
    const left = parts.map(([s, n]) => ({ s, n }));
    while (left.some((p) => p.n > 0)) for (const p of left) if (p.n-- > 0) symbols.push(p.s);
  }
  const step = 46;
  const atoms = symbols.map((symbol, i) => {
    if (total <= 3) return { symbol, x: (i - (total - 1) / 2) * step, y: 0, z: 0 };
    if (i === 0) return { symbol, x: 0, y: 0, z: 0 };
    const a = (2 * Math.PI * (i - 1)) / (total - 1) - Math.PI / 2;
    const ring = Math.max(step, (step / 2) / Math.sin(Math.PI / (total - 1)));
    return { symbol, x: ring * Math.cos(a), y: ring * Math.sin(a), z: 0 };
  });
  return { atoms, bonds: [], r: extent(atoms), fromModel: false };
}

export interface Species {
  shape: Shape;
  count: number;
}

interface Region {
  species: Species;
  x: number;
  w: number;
}

/** Side by side regions, each as wide as its share of the units to draw. */
function regions(list: Species[]): Region[] {
  const need = list.map((s) => s.shape.r * Math.sqrt(s.count) + 30);
  const sum = need.reduce((a, b) => a + b, 0);
  let x = -WORLD.w / 2;
  return list.map((species, i) => {
    const w = (WORLD.w * need[i]!) / sum;
    const region = { species, x, w };
    x += w;
    return region;
  });
}

const HEIGHT = WORLD.h - 50;
function grid({ species: { shape, count }, w }: Region): { cols: number; rows: number; fit: number } {
  let best = { cols: 1, rows: count, fit: 0 };
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const fit = Math.min(w / cols, HEIGHT / rows) / (2 * shape.r + 14);
    if (fit > best.fit) best = { cols, rows, fit };
  }
  return best;
}

function place(list: Species[], scale: number): { atoms: Placed[]; bonds: Shape['bonds']; side: number[] } {
  const atoms: Placed[] = [];
  const bonds: Shape['bonds'] = [];
  const side: number[] = [];
  regions(list).forEach((region, s) => {
    const { shape, count } = region.species;
    const { cols, rows } = grid(region);
    // Spread out, but not so far that a few units look lost.
    const dx = Math.min(region.w / cols, (2 * shape.r + 14) * scale * 1.5);
    const dy = Math.min(HEIGHT / rows, (2 * shape.r + 14) * scale * 1.3);
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, count - row * cols);
      const cx = region.x + region.w / 2 + ((i % cols) - (inRow - 1) / 2) * dx;
      const cy = (row - (rows - 1) / 2) * dy;
      const first = atoms.length;
      for (const a of shape.atoms) {
        atoms.push({ symbol: a.symbol, x: cx + a.x * scale, y: cy + a.y * scale, z: a.z });
        side.push(s);
      }
      for (const b of shape.bonds) bonds.push({ a: b.a + first, b: b.b + first, order: b.order });
    }
  });
  return { atoms, bonds, side };
}

/** Null when the two sides don't hold the same atoms (the build doesn't allow such an equation). */
export function planStage(reactants: Species[], products: Species[]): StagePlan | null {
  const scale = Math.min(1, ...[...regions(reactants), ...regions(products)].map((r) => grid(r).fit));
  const from = place(reactants, scale);
  const to = place(products, scale);
  if (from.atoms.length !== to.atoms.length) return null;
  // Each product place takes the nearest unused atom of its element.
  const goal: number[] = new Array(from.atoms.length).fill(-1);
  const slot: number[] = [];
  for (const [j, p] of to.atoms.entries()) {
    let best = -1;
    let dist = Infinity;
    from.atoms.forEach((a, i) => {
      if (a.symbol !== p.symbol || goal[i] !== -1) return;
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d < dist) [best, dist] = [i, d];
    });
    if (best < 0) return null;
    goal[best] = j;
    slot[j] = best;
  }
  return {
    start: from.atoms,
    end: goal.map((j) => to.atoms[j]!),
    side: from.side,
    startBonds: from.bonds,
    endBonds: to.bonds.map((b) => ({ a: slot[b.a]!, b: slot[b.b]!, order: b.order })),
    scale,
  };
}

/** One electron an atom brings to a shared pair, and the bonds it sits in. */
export interface SharedElectron {
  atom: number;
  /** Its place among the electrons this atom shares. */
  k: number;
  of: number;
  /** Index into endBonds, and which of the bond's pairs. */
  end: { bond: number; pair: number };
  /** The same for startBonds, when that bond is known. */
  start: { bond: number; pair: number } | null;
}

/**
 * The electrons shared in the products: each line of a bond is one pair, one
 * electron from each atom. Null unless every atom's lines are exactly the
 * electrons its verified valence count leaves it short of a full outer shell.
 */
export function planSharing(plan: StagePlan, valence: (symbol: string) => number | undefined): SharedElectron[] | null {
  const slots = (bonds: Shape['bonds']) => {
    const out: { bond: number; pair: number }[][] = plan.start.map(() => []);
    bonds.forEach((b, bond) => {
      for (let pair = 0; pair < b.order; pair++) for (const a of [b.a, b.b]) out[a]!.push({ bond, pair });
    });
    return out;
  };
  const [ends, starts] = [slots(plan.endBonds), slots(plan.startBonds)];
  const electrons: SharedElectron[] = [];
  for (const [atom, { symbol }] of plan.start.entries()) {
    const v = valence(symbol);
    if (v === undefined || ends[atom]!.length !== (symbol === 'H' ? 2 : 8) - v) return null;
    const known = starts[atom]!.length === ends[atom]!.length;
    ends[atom]!.forEach((end, k) => electrons.push({ atom, k, of: ends[atom]!.length, end, start: known ? starts[atom]![k]! : null }));
  }
  return electrons;
}

/** Two substances that don't react: placed side by side, to meet and part. */
export function planMeeting(a: Shape, b: Shape): StagePlan {
  const p = place([{ shape: a, count: 1 }, { shape: b, count: 1 }], 1);
  return { start: p.atoms, end: p.atoms, side: p.side, startBonds: p.bonds, endBonds: p.bonds, scale: 1 };
}
