// The animated atom (spec 3.2): protons and neutrons in the nucleus, electrons
// in their shells. Plain SVG plus CSS rotation, which the iPad composites on
// the GPU. Protons are red, neutrons blue and electrons yellow, and the legend
// names each. Predicted shells are dashed. With reduced motion
// on, the electrons stand still.

const NS = 'http://www.w3.org/2000/svg';
const SIZE = 400;
const C = SIZE / 2;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

export interface AtomModel {
  protons: number;
  neutrons: number;
  /** Electrons per shell, innermost first. Omitted when the arrangement is disputed. */
  shells?: number[];
  /** The shells are a prediction (draw them dashed). */
  predicted?: boolean;
  label: string;
}

/** Interleave protons and neutrons evenly, so neither clumps on one side. */
function particleKinds(p: number, n: number): ('p' | 'n')[] {
  const out: ('p' | 'n')[] = [];
  let pi = 0;
  let ni = 0;
  while (pi < p || ni < n) {
    if (ni >= n || (pi < p && (pi + 0.5) / p <= (ni + 0.5) / n)) {
      out.push('p');
      pi++;
    } else {
      out.push('n');
      ni++;
    }
  }
  return out;
}

/**
 * Places for the nucleus's particles, balanced around (0, 0). The spiral alone
 * is lopsided when there are only a few: hydrogen's one proton sat off to the side.
 */
export function nucleusSpots(count: number, spacing: number): { x: number; y: number }[] {
  const spots = Array.from({ length: count }, (_, i) => {
    const d = spacing * Math.sqrt(i + 0.5);
    const a = i * 2.39996323; // golden angle
    return { x: d * Math.cos(a), y: d * Math.sin(a) };
  });
  const mx = spots.reduce((n, p) => n + p.x, 0) / count;
  const my = spots.reduce((n, p) => n + p.y, 0) / count;
  return spots.map((p) => ({ x: p.x - mx, y: p.y - my }));
}

export function atomSvg(m: AtomModel): SVGSVGElement {
  const root = svg('svg', { viewBox: `0 0 ${SIZE} ${SIZE}`, class: 'atom', role: 'img', 'aria-label': m.label });

  // Nucleus: a sunflower (Vogel) spiral packs any number of particles evenly.
  const count = m.protons + m.neutrons;
  const r = Math.max(2.4, 10 / Math.pow(count, 0.25));
  const spacing = r * 1.85;
  const nucleusRadius = spacing * Math.sqrt(count) + r;
  const nucleus = svg('g', { class: 'nucleus' });
  const spots = nucleusSpots(count, spacing);
  particleKinds(m.protons, m.neutrons).forEach((kind, i) => {
    nucleus.append(
      svg('circle', {
        cx: (C + spots[i]!.x).toFixed(2),
        cy: (C + spots[i]!.y).toFixed(2),
        r,
        class: kind === 'p' ? 'proton' : 'neutron',
      }),
    );
  });

  // Shells, evenly spaced from just outside the nucleus to the edge.
  const shells = m.shells ?? [];
  const inner = nucleusRadius + 18;
  const outer = C - 10;
  const step = shells.length > 1 ? (outer - inner) / (shells.length - 1) : 0;
  shells.forEach((electrons, i) => {
    const radius = shells.length > 1 ? inner + step * i : Math.min(outer, inner + 40);
    root.append(svg('circle', { cx: C, cy: C, r: radius.toFixed(2), class: m.predicted ? 'shell predicted' : 'shell' }));
    const group = svg('g', { class: 'electrons' });
    // Outer shells turn more slowly; alternate directions.
    group.style.animationDuration = `${(14 + i * 6).toFixed(0)}s`;
    if (i % 2) group.style.animationDirection = 'reverse';
    for (let k = 0; k < electrons; k++) {
      const a = (2 * Math.PI * k) / electrons + i * 0.4;
      group.append(svg('circle', {
        cx: (C + radius * Math.cos(a)).toFixed(2),
        cy: (C + radius * Math.sin(a)).toFixed(2),
        r: shells.length > 5 ? 4 : 5.5,
        class: 'electron',
      }));
    }
    root.append(group);
  });
  root.append(nucleus);
  return root;
}

/** The legend: a labelled dot for each particle. */
export function atomLegend(): HTMLElement {
  const ul = document.createElement('ul');
  ul.className = 'atom-legend';
  for (const [cls, text] of [['proton', 'Proton'], ['neutron', 'Neutron'], ['electron', 'Electron']] as const) {
    const li = document.createElement('li');
    const s = svg('svg', { viewBox: '0 0 20 20', width: 18, height: 18, 'aria-hidden': 'true' });
    s.append(svg('circle', { cx: 10, cy: 10, r: 7, class: cls }));
    li.append(s, ` ${text}`);
    ul.append(li);
  }
  return ul;
}
