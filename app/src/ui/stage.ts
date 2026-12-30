// The reaction stage: a combination played out at the top of its result page.
// Atoms fly in, electrons cross or bonds change partners, energy moves out or
// in, and the product is left. Everything is a pure function of `t` (0 to 1),
// so dragging the picture or the slider runs it forward or back.
//
// It claims nothing new. Atoms come from the balanced equation, shapes from
// PubChem's models, electrons from planBond(), the ring's area from the
// reaction energy, and light, bubbles and smoke only from a verified statement
// that describes them (content/effects.ts). The captions are verified
// statements with their citations, or counts taken from the equation.

import { CONCEPTS } from '../content/concepts';
import { effectsFor, type Effect } from '../content/effects';
import type { Photo } from '../content/media';
import { atomTotals, parseFormula } from '../data/chemistry';
import { discover, readDiscoveries } from '../data/discoveries';
import { newlyDone } from '../data/progress';
import { isRange, isRenderable } from '../data/facts';
import { substanceFor, type ReactionData } from '../data/reactions';
import type { Compound, Fact, Reaction } from '../data/schema';
import type { AtomInfo, BondPlan } from './bond-diagram';
import { citation, el } from './fact';
import { num } from './format';
import { icon } from './icons';
import { WORLD, ballRadius, clusterShape, modelShape, planMeeting, planSharing, planStage, type Placed, type Shape, type SharedElectron, type Species, type StagePlan } from './stage-plan';
import { MEDIA, elementColor, formulaNode, loadModel } from './visuals';

const SECONDS = 11;
const TAU = Math.PI * 2;
type Ionic = Extract<BondPlan, { kind: 'ionic' }>;
type Covalent = Extract<BondPlan, { kind: 'covalent' }>;

interface Caption {
  at: number;
  nodes: () => (Node | string)[];
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, x: number) => a + (b - a) * x;
/** 0 before a, 1 after b, eased between. */
const during = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
/** The same scatter every time, so running it backwards retraces it. */
const scatter = (i: number) => {
  const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

const said = (f: Fact) => [String(f.value), ' ', citation(f.source.url, f.source.via)];

// ---- Drawing ---------------------------------------------------------------------------

class Painter {
  readonly g: CanvasRenderingContext2D;
  /** Fades everything drawn while it is set, to cross from one scene to another. */
  fade = 1;
  private readonly colors = new Map<string, string>();
  private readonly canvas: HTMLCanvasElement;
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d')!;
  }
  color(name: string): string {
    let c = this.colors.get(name);
    if (!c) {
      c = getComputedStyle(this.canvas).getPropertyValue(name).trim() || '#999';
      this.colors.set(name, c);
    }
    return c;
  }
  clear() {
    const { width: w, height: h } = this.canvas;
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.clearRect(0, 0, w, h);
    const k = Math.min(w / WORLD.w, h / WORLD.h);
    this.g.setTransform(k, 0, 0, k, w / 2, h / 2);
  }
  ball(x: number, y: number, r: number, symbol: string, alpha = 1, charge = '') {
    const { g } = this;
    if (alpha <= 0) return;
    const c = this.color(elementColor(symbol));
    const shine = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    shine.addColorStop(0, '#fff');
    shine.addColorStop(0.3, c);
    shine.addColorStop(1, c);
    g.globalAlpha = alpha * this.fade;
    g.fillStyle = shine;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.strokeStyle = this.color('--stage-bg');
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = this.color('--stage-label');
    g.font = `700 ${Math.max(9, r * (charge ? 0.72 : 0.85)).toFixed(1)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(symbol + charge, x, y + 1);
    g.globalAlpha = 1;
  }
  ring(x: number, y: number, r: number, alpha: number, color = '--stage-shell', width = 1.5) {
    const { g } = this;
    if (alpha <= 0) return;
    g.globalAlpha = alpha * this.fade;
    g.strokeStyle = this.color(color);
    g.lineWidth = width;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.stroke();
    g.globalAlpha = 1;
  }
  dot(x: number, y: number, r: number, color: string, alpha = 1) {
    const { g } = this;
    if (alpha <= 0) return;
    g.globalAlpha = alpha * this.fade;
    g.fillStyle = this.color(color);
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
  }
  /** A soft round glow that fades to nothing at its edge. */
  glow(x: number, y: number, r: number, color: string, alpha: number) {
    const { g } = this;
    if (alpha <= 0 || r <= 0) return;
    const c = this.color(color);
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, c);
    q.addColorStop(0.4, `color-mix(in srgb, ${c} 40%, transparent)`);
    q.addColorStop(1, 'transparent');
    g.globalAlpha = alpha * this.fade;
    g.fillStyle = q;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
    g.globalAlpha = 1;
  }
  /** A flame standing on y, `half` wide each side, rising to a row of tips and fading toward them. */
  flame(tips: { x: number; h: number }[], half: number, y: number, color: string, alpha: number) {
    const { g } = this;
    const top = Math.max(...tips.map((a) => a.h));
    if (alpha <= 0 || top <= 1) return;
    const c = this.color(color);
    const q = g.createLinearGradient(0, y, 0, y - top);
    q.addColorStop(0, c);
    q.addColorStop(0.45, `color-mix(in srgb, ${c} 75%, transparent)`);
    q.addColorStop(1, `color-mix(in srgb, ${c} 12%, transparent)`);
    g.globalAlpha = alpha * this.fade;
    g.fillStyle = q;
    g.beginPath();
    g.moveTo(-half * 0.75, y);
    let [px, ph] = [-half, 0.12 * top];
    g.quadraticCurveTo(-half * 1.05, y - ph * 0.5, px, y - ph);
    tips.forEach((a, i) => {
      const next = tips[i + 1];
      const [vx, vh] = next ? [(a.x + next.x) / 2, Math.min(a.h, next.h) * 0.62] : [half, 0.12 * top];
      // Belly out from the dip, then draw up to a point.
      g.bezierCurveTo(px + (a.x - px) * 0.1, y - mix(ph, a.h, 0.55), a.x - (a.x - px) * 0.12, y - a.h * 0.8, a.x, y - a.h);
      g.bezierCurveTo(a.x + (vx - a.x) * 0.12, y - a.h * 0.8, vx - (vx - a.x) * 0.1, y - mix(vh, a.h, 0.55), vx, y - vh);
      [px, ph] = [vx, vh];
    });
    g.quadraticCurveTo(half * 1.05, y - ph * 0.5, half * 0.75, y);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  }
  bonds(at: { x: number; y: number }[], list: Shape['bonds'], alpha: number, scale: number) {
    const { g } = this;
    if (alpha <= 0) return;
    g.globalAlpha = alpha * this.fade;
    g.strokeStyle = this.color('--stage-bond');
    g.lineWidth = 5 * scale;
    for (const { a, b, order } of list) {
      const p = at[a]!;
      const q = at[b]!;
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const nx = -(q.y - p.y) / len;
      const ny = (q.x - p.x) / len;
      for (let i = 0; i < order; i++) {
        const off = (i - (order - 1) / 2) * 10 * scale;
        g.beginPath();
        g.moveTo(p.x + nx * off, p.y + ny * off);
        g.lineTo(q.x + nx * off, q.y + ny * off);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }
}

const shellRadius = (i: number) => 34 + i * 21;
/** Place k of n on a shell, turning slowly. */
const onShell = (x: number, shell: number, k: number, n: number, t: number) => {
  const a = -Math.PI / 2 + (TAU * k) / n + t * SECONDS * (shell % 2 ? -0.45 : 0.4);
  return { x: x + shellRadius(shell) * Math.cos(a), y: shellRadius(shell) * Math.sin(a) };
};

/** Energy out (or in) as rings, their final area in proportion to the energy, and any light a source describes. */
function drawEnergy(p: Painter, t: number, share: number | null, inward: boolean, effects: Effect[]) {
  const u = clamp((t - 0.46) / 0.3);
  if (u <= 0 || u >= 1) return;
  const swell = Math.sin(Math.PI * Math.pow(u, 0.6));
  // With no reaction energy, any light is one modest size and there are no rings.
  const reach = 40 + 400 * Math.sqrt(share ?? 0.06);
  for (const e of effects) {
    if (e.kind !== 'light' && e.kind !== 'flame') continue;
    p.glow(0, 0, reach * 1.25, e.colors[0], (e.kind === 'flame' ? 0.4 : 0.85) * swell * e.strength);
    const n = Math.round(20 + 130 * Math.sqrt(share ?? 0.06));
    for (let i = 0; i < n; i++) {
      const v = clamp(u * 1.5 - scatter(i + 500) * 0.5);
      const a = scatter(i) * TAU;
      const d = 20 + v * reach * (0.6 + scatter(i + 900) * 0.7);
      p.dot(Math.cos(a) * d, Math.sin(a) * d, 1.5 + scatter(i + 70) * 2, e.colors[i % 3 ? 1 : 0], Math.sin(Math.PI * v) * 0.9 * e.strength);
    }
  }
  if (share === null) return;
  for (let k = 0; k < 3; k++) {
    const v = clamp(u * 1.6 - k * 0.3);
    if (v > 0 && v < 1) p.ring(0, 0, 20 + (reach - 20) * (inward ? 1 - v : v), Math.sin(Math.PI * v) * 0.9, '--stage-energy', 3);
  }
}

/** When anything described happening is on the picture. */
const EVENT = { from: 0.36, to: 0.8 };

/** Tongues of flame rising through the middle, in the color the source gives. Drawn behind the atoms. */
function drawFlames(p: Painter, t: number, share: number | null, effects: Effect[]) {
  const on = during(t, EVENT.from, 0.46) * (1 - during(t, 0.68, EVENT.to));
  if (on <= 0) return;
  for (const e of effects) {
    if (e.kind !== 'flame') continue;
    const size = 0.8 + 0.3 * Math.sqrt(share ?? 0.06);
    p.g.globalCompositeOperation = 'lighter';
    // One flame inside another, each with its own flickering tips.
    for (const [layer, count, wide, tall, alpha] of [[0, 6, 225, 300, 0.34], [1, 5, 165, 215, 0.46], [2, 4, 105, 130, 0.65]] as const) {
      const tips = Array.from({ length: count }, (_, i) => {
        const seed = scatter(i + layer * 20) * TAU;
        const beat = t * SECONDS * (3.5 + scatter(i + 40 + layer * 9) * 3);
        const across = (2 * (i + 0.5)) / count - 1;
        const flicker = 0.78 + 0.16 * Math.sin(beat + seed) + 0.08 * Math.sin(beat * 1.9 + i);
        return { x: (across * wide + Math.sin(beat * 0.6 + seed) * 10) * size, h: tall * size * (0.35 + 0.65 * on) * flicker * (1 - 0.6 * across * across) };
      });
      p.flame(tips, wide * size, 192, e.colors[layer === 1 ? 1 : 0], on * e.strength * alpha);
    }
    p.g.globalCompositeOperation = 'source-over';
  }
}

function drawMatter(p: Painter, t: number, effects: Effect[]) {
  for (const { kind } of effects) {
    if (kind === 'bubbles')
      for (let i = 0; i < 46; i++) {
        const v = clamp((t - 0.42 - scatter(i + 40) * 0.38) / 0.2);
        if (v <= 0 || v >= 1) continue;
        const x = (scatter(i) - 0.5) * 460 + Math.sin(v * 9 + i) * 6;
        p.ring(x, 150 - v * 330, 3 + scatter(i + 9) * 7, Math.sin(Math.PI * v), '--stage-bond', 2);
      }
    if (kind === 'smoke')
      for (let i = 0; i < 34; i++) {
        const v = clamp((t - 0.42 - scatter(i + 40) * 0.25) / 0.33);
        if (v <= 0 || v >= 1) continue;
        p.glow((scatter(i) - 0.5) * 300 * (1 + v), 70 - v * 210, 45 + v * 75, '--light-white', Math.sin(Math.PI * v) * 0.3);
      }
    if (kind === 'settle')
      for (let i = 0; i < 90; i++) {
        const v = clamp((t - 0.5 - scatter(i + 40) * 0.25) / 0.22);
        if (v <= 0) continue;
        p.dot((scatter(i) - 0.5) * 620, mix(-40, 172 + scatter(i + 7) * 14, v * v), 2 + scatter(i + 3) * 2.5, '--light-white', Math.min(1, v * 4) * 0.85);
      }
  }
}

/** Electrons crossing from metal atoms to non-metal atoms, close up. */
function drawIonic(p: Painter, t: number, plan: Ionic, alpha: number) {
  if (alpha <= 0) return;
  const givers = new Set(plan.transfers.map((x) => x.from));
  // A lone atom of one kind goes in the middle of the other kind.
  const metals = plan.atoms.map((_, i) => i).filter((i) => givers.has(i));
  const others = plan.atoms.map((_, i) => i).filter((i) => !givers.has(i));
  const order: number[] = [];
  const [few, many] = metals.length <= others.length ? [metals, others] : [others, metals];
  if (many.length > few.length) many.forEach((m, i) => order.push(m, ...(few[i] !== undefined ? [few[i]!] : [])));
  else metals.forEach((m, i) => order.push(m, others[i]!));

  const moved = during(t, 0.26, 0.48);
  const close = during(t, 0.46, 0.56);
  const before = (i: number) => shellRadius(plan.atoms[i]!.shells.length - 1);
  const after = (i: number) => shellRadius(plan.atoms[i]!.shells.length - (givers.has(i) ? 2 : 1));
  const row = (radius: (i: number) => number, gap: number) => {
    const xs = new Map<number, number>();
    let x = 0;
    for (const i of order) {
      xs.set(i, x + radius(i));
      x += 2 * radius(i) + gap;
    }
    const mid = (x - gap) / 2;
    for (const [i, v] of xs) xs.set(i, v - mid);
    return { xs, width: x - gap };
  };
  const wide = row(before, 40);
  const tight = row(after, -6);
  const zoom = Math.min(1, (WORLD.w - 40) / wide.width);
  const enter = 1 - during(t, 0, 0.22);
  const xOf = (i: number) => {
    const w = wide.xs.get(i)!;
    return mix(w + (w < 0 ? -1 : 1) * enter * 330, tight.xs.get(i)!, close);
  };

  p.g.save();
  p.g.scale(zoom, zoom);
  const given = plan.atoms.map(() => 0);
  const taken = plan.atoms.map(() => 0);
  for (const x of plan.transfers) {
    given[x.from]!++;
    taken[x.to]!++;
  }
  plan.atoms.forEach((a, i) => {
    const outer = a.shells.length - 1;
    a.shells.forEach((n, s) => {
      const gives = s === outer && givers.has(i);
      p.ring(xOf(i), 0, shellRadius(s), alpha * (gives ? 1 - moved : 1));
      if (gives) return;
      for (let k = 0; k < n; k++) {
        const e = onShell(xOf(i), s, k, s === outer ? 8 : n, t);
        p.dot(e.x, e.y, 5, '--stage-electron', alpha);
      }
    });
  });
  // The outer shell that is left, or filled, lights up as the last electron lands.
  const full = during(t, 0.44, 0.5) * (1 - during(t, 0.6, 0.68));
  plan.atoms.forEach((a, i) => {
    const s = a.shells.length - (givers.has(i) ? 2 : 1);
    if (s >= 0) p.ring(xOf(i), 0, shellRadius(s), alpha * full, '--stage-electron', 3);
  });
  const out = plan.atoms.map(() => 0);
  const into = plan.atoms.map((a) => a.shells.at(-1)!);
  plan.transfers.forEach((x, j) => {
    const from = plan.atoms[x.from]!;
    const to = plan.atoms[x.to]!;
    const u = during(t, 0.26 + Math.min(j, 3) * 0.03, 0.4 + Math.min(j, 3) * 0.03);
    const a = onShell(xOf(x.from), from.shells.length - 1, out[x.from]!++, from.shells.at(-1)!, t);
    const b = onShell(xOf(x.to), to.shells.length - 1, into[x.to]!++, 8, t);
    const hop = Math.sin(Math.PI * u);
    const ex = mix(a.x, b.x, u);
    const ey = mix(a.y, b.y, u) - hop * 70;
    p.glow(ex, ey, 26, '--stage-electron', hop * 0.6 * alpha);
    p.dot(ex, ey, 5 + 2.5 * hop, '--stage-electron', alpha);
  });
  const sup = (n: number, sign: string) => (n ? `${n > 1 ? '⁰¹²³⁴'[n] : ''}${sign}` : '');
  plan.atoms.forEach((a, i) => p.ball(xOf(i), 0, 23, a.symbol, alpha, moved > 0.98 ? sup(given[i]!, '⁺') || sup(taken[i]!, '⁻') : ''));
  p.g.restore();
}

/** Sodium chloride's repeating pattern, flying together. */
const LATTICE = Array.from({ length: 64 }, (_, n) => {
  const [i, j, k] = [n >> 4, (n >> 2) & 3, n & 3];
  return { x: i - 1.5, y: j - 1.5, z: k - 1.5, metal: (i + j + k) % 2 === 0 };
});
function drawLattice(p: Painter, t: number, metal: string, other: string) {
  const yaw = 0.2 + t * 2.4;
  LATTICE.map((a) => {
    const far = Math.hypot(a.x, a.y, a.z) / 2.6;
    const u = during(t, 0.64 + far * 0.08, 0.77 + far * 0.1);
    const s = 1 + (1 - u) * 2.2;
    const x = (a.x * Math.cos(yaw) + a.z * Math.sin(yaw)) * s;
    const z = (a.z * Math.cos(yaw) - a.x * Math.sin(yaw)) * s;
    return { x, y: a.y * s * 0.91 - z * 0.41, z: a.y * s * 0.41 + z * 0.91, u, metal: a.metal };
  })
    .sort((a, b) => a.z - b.z)
    .forEach((a) => {
      const k = 10 / (10 - a.z);
      p.ball(a.x * 62 * k, a.y * 62 * k, (a.metal ? 22 : 28) * k, a.metal ? metal : other, a.u, a.metal ? '⁺' : '⁻');
    });
}

/** Hydrogen atoms moving in on one atom, close up, until each pair of electrons is shared. */
function drawCovalent(p: Painter, t: number, plan: Covalent) {
  const outer = plan.center.shells.length - 1;
  const R = shellRadius(outer);
  const near = R + shellRadius(0) - 16; // the shells overlap where the pair is shared
  const zoom = Math.min(1.45, (WORLD.h / 2 - 12) / (near + shellRadius(0)));
  const come = during(t, 0.29, 0.46);
  const joined = during(t, 0.44, 0.5);
  const places = plan.hydrogens + plan.lonePairs;
  const angle = (i: number) => (plan.hydrogens === 1 ? 0 : -Math.PI / 2) + (TAU * i) / places;
  p.g.save();
  p.g.scale(zoom, zoom);
  plan.center.shells.forEach((n, s) => {
    p.ring(0, 0, shellRadius(s), 1);
    if (s === outer) return;
    for (let k = 0; k < n; k++) {
      const e = onShell(0, s, k, n, t);
      p.dot(e.x, e.y, 4.5, '--stage-electron');
    }
  });
  p.ring(0, 0, R, joined, '--stage-electron', 3);
  const on = (a: number, r: number, x = 0, y = 0) => ({ x: x + r * Math.cos(a), y: y + r * Math.sin(a) });
  for (let i = 0; i < places; i++) {
    const a = angle(i);
    if (i >= plan.hydrogens) {
      for (const off of [-0.16, 0.16]) {
        const e = on(a + off, R);
        p.dot(e.x, e.y, 5, '--stage-electron');
      }
      continue;
    }
    const h = on(a, mix(near + 150, near, come));
    p.ring(h.x, h.y, shellRadius(0), 1);
    p.ring(h.x, h.y, shellRadius(0), joined, '--stage-electron', 3);
    // Its electron comes round to the near side, beside the one waiting there.
    const pair = R - 8;
    const spot = Math.atan2(8, pair);
    const [mine, landing] = [on(a - spot, pair), on(a + spot, pair)];
    const riding = on(a + Math.PI - (1 - come) * 2.2, shellRadius(0), h.x, h.y);
    const beside = during(t, 0.4, 0.46);
    const theirs = { x: mix(riding.x, landing.x, beside), y: mix(riding.y, landing.y, beside) };
    const mid = on(a, pair);
    p.glow(mid.x, mid.y, 34, '--stage-electron', joined * 0.55);
    p.dot(mine.x, mine.y, 5.5, '--stage-electron');
    p.dot(theirs.x, theirs.y, 5.5, '--stage-electron');
    p.ball(h.x, h.y, 14, 'H');
  }
  p.ball(0, 0, 21, plan.center.symbol);
  p.g.restore();
}

function drawSwap(p: Painter, t: number, plan: StagePlan, single: boolean, shared: SharedElectron[] | null) {
  const enter = 1 - during(t, 0, 0.22);
  const go = during(t, 0.3, 0.62);
  const shake = during(t, 0.22, 0.34) * (1 - during(t, 0.58, 0.7));
  const at = plan.start.map((a, i) => {
    const b = plan.end[i]!;
    const from = single ? 0 : plan.side[i] ? 460 : -460;
    const wave = Math.sin(Math.PI * go) * (i % 2 ? 26 : -26) * plan.scale;
    return {
      x: mix(a.x + from * enter, b.x, go) + Math.sin(t * 280 + i * 2) * shake * 3,
      y: mix(a.y - (single ? enter * 330 : 0), b.y, go) + wave + Math.cos(t * 240 + i * 3) * shake * 3,
    };
  });
  p.bonds(at, plan.startBonds, 1 - during(t, 0.26, 0.38), plan.scale);
  p.bonds(at, plan.endBonds, during(t, 0.56, 0.66), plan.scale);
  // Nearer atoms are drawn over the ones behind them.
  at.map((a, i) => ({ ...a, z: mix(plan.start[i]!.z, plan.end[i]!.z, go), symbol: plan.start[i]!.symbol }))
    .sort((a, b) => a.z - b.z)
    .forEach((a) => p.ball(a.x, a.y, ballRadius(a.symbol) * plan.scale, a.symbol));
  if (!shared) return;
  // Each shared electron leaves its old pair, rides on its own atom, and pairs up again.
  const apart = during(t, 0.26, 0.38);
  const pairing = during(t, 0.54, 0.66);
  const r = Math.max(3, 5 * plan.scale);
  for (const s of shared) {
    const me = at[s.atom]!;
    const turn = (TAU * s.k) / s.of + s.atom * 1.7 + t * SECONDS * 0.5;
    const rim = ballRadius(plan.start[s.atom]!.symbol) * plan.scale + r;
    let e = { x: me.x + rim * Math.cos(turn), y: me.y + rim * Math.sin(turn) };
    const inBond = (bonds: Shape['bonds'], { bond, pair }: SharedElectron['end']) => {
      const b = bonds[bond]!;
      const [from, to] = [at[b.a]!, at[b.b]!];
      const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const [ux, uy] = [(to.x - from.x) / len, (to.y - from.y) / len];
      // The middle of the gap between the two balls, not between their centres.
      const [ra, rb] = [b.a, b.b].map((i) => ballRadius(plan.start[i!]!.symbol) * plan.scale) as [number, number];
      const mid = (len + ra - rb) / 2 + (s.atom === b.a ? -1 : 1) * r * 1.05;
      const off = (pair - (b.order - 1) / 2) * 10 * plan.scale * (b.order > 1 ? 1.5 : 1);
      return { x: from.x + ux * mid - uy * off, y: from.y + uy * mid + ux * off };
    };
    const go2 = (to: { x: number; y: number }, u: number) => (e = { x: mix(e.x, to.x, u), y: mix(e.y, to.y, u) });
    if (s.start && apart < 1) go2(inBond(plan.startBonds, s.start), 1 - apart);
    if (pairing > 0) go2(inBond(plan.endBonds, s.end), pairing);
    p.glow(e.x, e.y, r * 3.5, '--stage-electron', 0.5 * during(t, 0.6, 0.66) * (1 - during(t, 0.7, 0.78)));
    p.dot(e.x, e.y, r, '--stage-electron');
  }
}

/** Two substances meet, touch and part, unchanged. */
function drawBounce(p: Painter, t: number, plan: StagePlan, shells: (number[] | undefined)[]) {
  const HIT = 0.42;
  const back = t < HIT ? 0 : 1 - Math.pow(1 - (t - HIT) / (1 - HIT), 2);
  const groups = [0, 1].map((s) => plan.start.filter((_, i) => plan.side[i] === s));
  const edge = (a: Placed, s: number) => (shells[s] ? shellRadius(shells[s]!.length - 1) : ballRadius(a.symbol));
  const touch = [-Math.max(...groups[0]!.map((a) => a.x + edge(a, 0))), -Math.min(...groups[1]!.map((a) => a.x - edge(a, 1)))];
  const shift = (s: number) => (t < HIT ? mix(s ? 460 : -460, touch[s]!, t / HIT) : mix(touch[s]!, 0, back));
  const mid = groups.map((g) => g.reduce((x, a) => x + a.x, 0) / g.length);
  const at = plan.start.map((a, i) => {
    const s = plan.side[i]!;
    const turn = back * (s ? 0.7 : -0.5);
    const dx = a.x - mid[s]!;
    return { x: mid[s]! + shift(s) + dx * Math.cos(turn) - a.y * Math.sin(turn), y: dx * Math.sin(turn) + a.y * Math.cos(turn) };
  });
  p.bonds(at, plan.startBonds, 1, 1);
  at.forEach((a, i) => {
    const own = shells[plan.side[i]!];
    own?.forEach((n, s) => {
      p.ring(a.x, a.y, shellRadius(s), 1);
      for (let k = 0; k < n; k++) {
        const e = onShell(a.x, s, k, n, t);
        p.dot(e.x, e.y + a.y, 5, '--stage-electron');
      }
    });
    p.ball(a.x, a.y, own ? 23 : ballRadius(plan.start[i]!.symbol), plan.start[i]!.symbol);
  });
}

// ---- What to show -------------------------------------------------------------------------

async function shapeOf(c: Compound): Promise<Shape | null> {
  const m = await loadModel(c);
  if (m) return modelShape(m['3d']);
  const f = isRenderable(c.formula) ? parseFormula(c.formula.value) : null;
  return f ? clusterShape(f) : null;
}

async function speciesOf(side: Reaction['reactants'], data: ReactionData): Promise<Species[] | null> {
  const out: Species[] = [];
  for (const s of side ?? []) {
    const c = data.compounds.get(s.substance);
    const shape = c && (await shapeOf(c));
    if (!shape) return null;
    out.push({ shape, count: s.coefficient });
  }
  return out.length ? out : null;
}

/** "2 H₂ and 1 O₂" */
function amounts(side: Reaction['reactants'], data: ReactionData): (Node | string)[] {
  return (side ?? []).flatMap((s, i) => {
    const c = data.compounds.get(s.substance);
    return [i ? ' and ' : '', `${s.coefficient} `, formulaNode(c && isRenderable(c.formula) ? c.formula.value : '?')];
  });
}

export interface StageOptions {
  data: ReactionData;
  /** The largest reaction energy in the set. */
  energyMax: number;
  /** The checked electron transfer, when there is one. */
  bond: BondPlan | null;
  info: (symbol: string) => Promise<AtomInfo | undefined>;
  /** A photo of the product to end on. */
  photo?: Photo;
  /** The crystal pattern of the product has a verified statement. */
  lattice: boolean;
  /** Cards laid out around the picture, told the time (0 to 1) whenever it changes. */
  summary?: { cards: HTMLElement[]; at: (t: number) => void };
}

export async function reactionStage(r: Reaction, o: StageOptions): Promise<HTMLElement | null> {
  const { data } = o;
  const { effects, statement } = effectsFor(r);
  const captions: Caption[] = [];
  let draw: (p: Painter, t: number) => void;
  let clusters = false;

  if (r.kind === 'no-reaction') {
    const subs = r.inputs.map((id) => substanceFor(id, data));
    const shapes = await Promise.all(subs.map((c) => (c ? shapeOf(c) : null)));
    if (shapes.length !== 2 || !shapes[0] || !shapes[1]) return null;
    // Single atoms with few enough shells to fit are drawn with their electrons.
    const shells = await Promise.all(
      shapes.map(async (s) => {
        if (s!.atoms.length !== 1) return undefined;
        const found = (await o.info(s!.atoms[0]!.symbol))?.shells;
        return found && found.length <= 3 ? found : undefined;
      }),
    );
    const plan = planMeeting(shapes[0], shapes[1]);
    draw = (p, t) => drawBounce(p, t, plan, shells);
    captions.push({ at: 0, nodes: () => [`${r.title} meet.`] });
    const [says, why] = [r.summary[0], r.whyNot?.[0]];
    if (says && isRenderable(says)) captions.push({ at: 0.42, nodes: () => said(says) });
    if (why && isRenderable(why)) captions.push({ at: 0.74, nodes: () => said(why) });
  } else {
    const [from, to] = [await speciesOf(r.reactants, data), await speciesOf(r.products, data)];
    if (!from || !to) return null;
    const h = r.energy?.enthalpy;
    const energy = h && isRenderable(h) ? (h.value as number | { min: number; max: number }) : null;
    const size = energy === null ? null : isRange(energy) ? Math.max(Math.abs(energy.min), Math.abs(energy.max)) : Math.abs(energy);
    const inward = energy !== null && (isRange(energy) ? energy.min : energy) > 0;
    const share = size === null ? null : size / o.energyMax;

    /** A second sentence about the bond, for when it has formed. */
    let then: Fact | undefined;
    if (o.bond?.kind === 'ionic') {
      const plan = o.bond;
      const metal = plan.atoms[plan.transfers[0]!.from]!.symbol;
      const other = plan.atoms[plan.transfers[0]!.to]!.symbol;
      draw = (p, t) => {
        drawFlames(p, t, share, effects);
        drawEnergy(p, t, share, inward, effects);
        drawIonic(p, t, plan, o.lattice ? 1 - during(t, 0.64, 0.72) : 1);
        if (o.lattice && t > 0.64) drawLattice(p, t, metal, other);
      };
      const count = (s: string) => plan.atoms.filter((a) => a.symbol === s).length;
      captions.push({ at: 0, nodes: () => [`Close up: ${count(metal)} ${metal} and ${count(other)} ${other}, with the electrons in their shells.`] });
      const why = r.bonding?.why[0];
      if (why && isRenderable(why)) captions.push({ at: 0.24, nodes: () => said(why) });
      then = r.bonding?.why[1];
    } else {
      const plan = planStage(from, to);
      if (!plan) return null;
      clusters = [...from, ...to].some((s) => !s.shape.fromModel && s.shape.atoms.length > 1);
      // Shared pairs are drawn only where the bond is checked as covalent.
      const covalent = r.bonding?.type && isRenderable(r.bonding.type) && r.bonding.type.value === 'covalent';
      const valences = new Map<string, number | undefined>();
      if (covalent) for (const s of new Set(plan.start.map((a) => a.symbol))) valences.set(s, (await o.info(s))?.valence);
      const shared = covalent ? planSharing(plan, (s) => valences.get(s)) : null;
      const near = o.bond?.kind === 'covalent' ? o.bond : null;
      draw = (p, t) => {
        drawFlames(p, t, share, effects);
        drawEnergy(p, t, share, inward, effects);
        const close = near ? during(t, 0.23, 0.29) * (1 - during(t, 0.6, 0.67)) : 0;
        p.fade = 1 - close;
        if (close < 1) drawSwap(p, t, plan, from.length === 1, shared);
        p.fade = close;
        if (near && close > 0) drawCovalent(p, t, near);
        p.fade = 1;
        drawMatter(p, t, effects);
      };
      const terms = (r.reactants ?? []).map((s) => ({ coefficient: s.coefficient, composition: parseFormula(String(data.compounds.get(s.substance)!.formula.value))! }));
      const totals = Object.entries(atomTotals(terms)).map(([s, n]) => `${n} ${s}`);
      const counted = totals.length > 1 ? `${totals.slice(0, -1).join(', ')} and ${totals.at(-1)}` : totals[0]!;
      captions.push({ at: 0, nodes: () => ['Start with ', ...amounts(r.reactants, data), '.'] });
      const why = shared ? r.bonding!.why[0] : undefined;
      const sharing = why && isRenderable(why) ? why : undefined;
      if (shared) then = r.bonding!.why[1];
      const opening = near ? `Close up: ${near.hydrogens} H and 1 ${near.center.symbol}, with the electrons in their shells. ` : `The atoms change partners. Count them: ${counted}, before and after. `;
      captions.push({ at: 0.24, nodes: () => [opening, ...(sharing ? said(sharing) : [])] });
    }
    const second = then && isRenderable(then) ? then : undefined;
    if (second) captions.push({ at: 0.44, nodes: () => said(second) });
    if (statement || (h && size !== null)) {
      captions.push({
        at: second ? 0.56 : 0.47,
        nodes: () => {
          const out: (Node | string)[] = statement ? said(statement) : [];
          if (h && energy !== null) {
            const text = isRange(energy) ? `${num(Math.abs(energy.max))} to ${num(Math.abs(energy.min))}` : num(Math.abs(energy));
            out.push(statement ? ' ' : '', `${text} kJ ${inward ? 'taken in' : 'given out'} by the equation as written. `, citation(h.source.url, h.source.via));
          }
          return out;
        },
      });
    }
    const made = r.summary[0];
    if (o.lattice) captions.push({ at: 0.7, nodes: () => [CONCEPTS.saltLattice.text, ' ', citation(CONCEPTS.saltLattice.url)] });
    if (made && isRenderable(made)) captions.push({ at: o.lattice ? 0.9 : 0.76, nodes: () => said(made) });
  }
  return player(r, o, captions, draw, clusters);
}

// ---- The player ---------------------------------------------------------------------------

function player(r: Reaction, o: StageOptions, captions: Caption[], draw: (p: Painter, t: number) => void, clusters: boolean): HTMLElement {
  const root = el('figure', 'stage');
  const view = el('div', 'stage-view');
  const canvas = el('canvas', 'stage-canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${r.title}, played out atom by atom`);
  view.append(canvas);
  let photo: HTMLImageElement | null = null;
  if (o.photo) {
    photo = el('img', 'stage-photo');
    photo.src = MEDIA + o.photo.file;
    photo.alt = '';
    view.append(photo);
  }
  // What a source says is happening is also named, so it isn't left to a color.
  const { effects } = effectsFor(r);
  const event = el('p', 'stage-event');
  if (effects.length) {
    if (effects.some((e) => e.kind === 'flame')) event.append(icon('flame', 20));
    event.append(effects.map((e) => e.label).join(', '));
    view.append(event);
  }
  const bar = el('div', 'stage-bar');
  const button = el('button', 'stage-play', 'Play');
  button.type = 'button';
  const slider = el('input', 'stage-slider');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '1000';
  slider.value = '0';
  slider.setAttribute('aria-label', 'Move through the reaction');
  bar.append(button, slider);
  const caption = el('p', 'stage-caption');
  const energyShown = r.energy?.enthalpy && isRenderable(r.energy.enthalpy);
  const lit = effects.filter((e) => e.kind === 'light' || e.kind === 'flame');
  const notes = ['Drag the picture to run it forward or back. The paths, sizes and distances are simplified.'];
  if (energyShown) notes.push('The rings show energy moving, and their area follows the reaction energy.');
  else if (lit.length) notes.push('There is no reaction energy for this one, so its light is not to scale.');
  if (lit.some((e) => e.colorUnknown)) notes.push('The source doesn’t give the color of the light, so it is drawn in a plain one.');
  if (clusters) notes.push('Touching atoms with no line between them are only grouped as in the formula.');
  if (o.summary) root.classList.add('with-cards');
  root.append(view, bar, ...(o.summary?.cards ?? []), caption, el('figcaption', 'stage-note', notes.join(' ')));

  const painter = new Painter(canvas);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let t = calm ? 0.22 : 0; // both substances in view while it waits
  let playing = false;
  let started = calm; // with reduced motion it waits for Play
  let visible = false;
  let last = 0;
  let frame = 0;
  let shown = -1;
  let ended = false;

  function paint() {
    painter.clear();
    draw(painter, t);
    if (photo) photo.style.opacity = String(during(t, 0.88, 0.97));
    event.style.opacity = String(during(t, EVENT.from, 0.42) * (1 - during(t, 0.74, EVENT.to)));
    slider.value = String(Math.round(t * 1000));
    o.summary?.at(t);
    const label = playing ? 'Pause' : t >= 1 ? 'Play again' : 'Play';
    if (button.textContent !== label) button.textContent = label;
    let i = 0;
    captions.forEach((c, k) => {
      if (c.at <= t) i = k;
    });
    if (i !== shown) {
      shown = i;
      caption.replaceChildren(...(captions[i]?.nodes() ?? []));
      if (photo && i === captions.length - 1) {
        caption.append(' ', el('span', 'note', `Photo: ${o.photo!.endsStage}. ${o.photo!.credit}`), ' ', citation(o.photo!.sourceUrl));
      }
    }
    if (t >= 0.995 && !ended) {
      ended = true;
      celebrate();
    }
  }

  function celebrate() {
    const before = readDiscoveries();
    const { fresh, found, total } = discover(r, o.data);
    view.dispatchEvent(new CustomEvent('watched', { bubbles: true })); // for the challenge above it
    const news = newlyDone(before, readDiscoveries(), o.data);
    if (!fresh.length && !news.challenges && !news.badges.length) return;
    const badge = el('p', 'stage-found');
    badge.setAttribute('role', 'status');
    const names = fresh.map((c) => c.name.value).join(' and ');
    const words = el('span');
    if (fresh.length) words.append(el('strong', undefined, `New discovery: ${names}`), el('span', 'stage-count', `${found} of ${total} compounds made`));
    if (news.challenges) words.append(el('strong', 'stage-news', news.challenges > 1 ? `${news.challenges} challenges done` : 'Challenge done'));
    if (news.badges.length) words.append(el('strong', 'stage-news', `New badge: ${news.badges.join(' and ')}`));
    badge.append(icon('star', 20), words);
    // A phone's picture is too small to hold it, so there it sits just below.
    if (window.matchMedia('(max-width: 719px)').matches) {
      badge.classList.add('below');
      view.after(badge);
    } else view.append(badge);
  }

  function tick(now: number) {
    frame = 0;
    if (!playing || !visible || !canvas.isConnected) return;
    t = Math.min(1, t + (last ? Math.min(0.05, (now - last) / 1000) : 0) / SECONDS);
    last = now;
    if (t >= 1) playing = false;
    paint();
    run();
  }
  function run() {
    if (playing && visible && !frame) frame = requestAnimationFrame(tick);
  }
  function play() {
    started = true;
    if (t >= 1) t = 0;
    playing = true;
    last = 0;
    paint();
    run();
  }
  function seek(to: number) {
    started = true;
    playing = false;
    t = clamp(to);
    paint();
  }

  button.addEventListener('click', () => {
    if (!playing) return play();
    playing = false;
    paint();
  });
  slider.addEventListener('input', () => seek(Number(slider.value) / 1000));
  let drag: { x: number; t: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, t };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const moved = e.clientX - drag.x;
    if (Math.abs(moved) > 4) seek(drag.t + moved / canvas.clientWidth);
  });
  const drop = () => (drag = null);
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  new ResizeObserver(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    paint();
  }).observe(canvas);
  // Plays once when it is first seen, and rests while it is out of sight.
  new IntersectionObserver(
    ([e]) => {
      visible = e!.isIntersecting;
      last = 0;
      if (visible && !started) play();
      else run();
    },
    { threshold: 0.4 },
  ).observe(view);
  return root;
}
