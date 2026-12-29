// The reaction stage on every real reaction: no atom appears, vanishes or
// changes element, everything fits the picture, and light, bubbles and smoke
// are drawn only where a verified statement describes them.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EFFECTS, effectsFor } from '../app/src/content/effects';
import { parseFormula } from '../app/src/data/chemistry';
import { compoundsMade, discover, readDiscoveries } from '../app/src/data/discoveries';
import { buildData } from '../app/src/data/reactions';
import type { Dataset, Reaction } from '../app/src/data/schema';
import { WORLD, ballRadius, clusterShape, modelShape, planStage, type Species } from '../app/src/ui/stage-plan';
import { ROOT } from './integrity';

const read = <T>(p: string): T => JSON.parse(readFileSync(join(ROOT, p), 'utf8')) as T;
const data = buildData(read<Dataset<'compounds'>>('data/verified/compounds.json'), read<Dataset<'reactions'>>('data/verified/reactions.json'));
const reactions = data.reactions.filter((r) => r.kind !== 'no-reaction');

const species = (side: Reaction['reactants']): Species[] =>
  side!.map((s) => {
    const file = `data/models/cid-${s.substance.split('-').pop()}.json`;
    const shape = existsSync(join(ROOT, file))
      ? modelShape(read<{ '3d': Parameters<typeof modelShape>[0] }>(file)['3d'])
      : clusterShape(parseFormula(data.compounds.get(s.substance)!.formula.value as string)!);
    return { shape, count: s.coefficient };
  });

describe('stage plans', () => {
  it.each(reactions.map((r) => [r.id, r] as const))('%s keeps every atom and fits', (_, r) => {
    const plan = planStage(species(r.reactants), species(r.products))!;
    expect(plan).not.toBeNull();
    expect(plan.end.map((a) => a.symbol)).toEqual(plan.start.map((a) => a.symbol));
    // The atoms drawn are the equation's own, counted from its formulas.
    const want = r.reactants!.reduce((n, s) => n + s.coefficient * Object.values(parseFormula(data.compounds.get(s.substance)!.formula.value as string)!).reduce((a, b) => a + b, 0), 0);
    expect(plan.start.length).toBe(want);
    for (const [atoms, bonds] of [[plan.start, plan.startBonds], [plan.end, plan.endBonds]] as const) {
      for (const a of atoms) {
        const edge = ballRadius(a.symbol) * plan.scale;
        expect(Math.abs(a.x) + edge).toBeLessThanOrEqual(WORLD.w / 2);
        expect(Math.abs(a.y) + edge).toBeLessThanOrEqual(WORLD.h / 2);
      }
      for (const b of bonds) expect(Math.hypot(atoms[b.a]!.x - atoms[b.b]!.x, atoms[b.a]!.y - atoms[b.b]!.y)).toBeLessThan(140 * plan.scale);
    }
    // Two atoms never share a place.
    for (const atoms of [plan.start, plan.end])
      atoms.forEach((a, i) => atoms.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(4 * plan.scale)));
  });

  it('refuses two sides that hold different atoms', () => {
    const one = (f: string) => [{ shape: clusterShape(parseFormula(f)!), count: 1 }];
    expect(planStage(one('NaCl'), one('KCl'))).toBeNull();
    expect(planStage(one('O2'), one('O3'))).toBeNull();
  });
});

describe('effects', () => {
  it('each rest on wording that is still in a verified statement', () => {
    const facts = new Map(data.reactions.flatMap((r) => r.summary.map((f) => [f.verification.recordId, f] as const)));
    for (const e of EFFECTS) expect(facts.get(e.record)?.value, e.record).toContain(e.quote);
  });

  it('go away when the statement stops saying so, or stops being verified', () => {
    const r = structuredClone(data.reactions.find((x) => x.id === 'reaction:lithium-oxygen')!);
    expect(effectsFor(r).effects).toHaveLength(1);
    r.summary[1]!.value = 'Lithium burns.';
    expect(effectsFor(r).effects).toEqual([]);
    const s = structuredClone(data.reactions.find((x) => x.id === 'reaction:lithium-oxygen')!);
    (s.summary[1]!.verification as { status: string }).status = 'fail';
    expect(effectsFor(s).effects).toEqual([]);
  });

  it('give rusting iron no light, however much energy it gives out', () => {
    expect(effectsFor(data.reactions.find((r) => r.id === 'reaction:iron-oxygen')!).effects).toEqual([]);
  });
});

describe('discoveries', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    return () => vi.unstubAllGlobals();
  });
  const salt = data.reactions.find((r) => r.id === 'reaction:sodium-chlorine')!;

  it('counts a compound once', () => {
    const first = discover(salt, data);
    expect(first.fresh.map((c) => c.name.value)).toEqual(['sodium chloride']);
    expect(first.found).toBe(1);
    expect(first.total).toBeGreaterThan(20);
    expect(discover(salt, data)).toMatchObject({ fresh: [], found: 1 });
  });

  it('leaves out pure elements, and survives a damaged store', () => {
    expect(compoundsMade(data.reactions.find((r) => r.id === 'reaction:water-splitting')!, data)).toEqual([]);
    localStorage.setItem('atomitron.discoveries', '[broken');
    expect(readDiscoveries()).toEqual({});
    expect(discover(salt, data).found).toBe(1);
  });
});
