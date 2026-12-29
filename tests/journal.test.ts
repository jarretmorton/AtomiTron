// The journal, run on the real verified data: every challenge can be done,
// every clue is a verified statement that hides its answer, badges can all be
// earned, and a backup restores exactly or changes nothing.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BLANK, CHALLENGES, blanked, clueFact, isClue } from '../app/src/content/challenges';
import { backupName, makeBackup, planRestore } from '../app/src/data/backup';
import { parseFormula } from '../app/src/data/chemistry';
import { discover, makeable, readDiscoveries, type Discoveries } from '../app/src/data/discoveries';
import { isRenderable } from '../app/src/data/facts';
import { badges, challengesDone, earned, newlyDone } from '../app/src/data/progress';
import { buildData, findEntries, fromTokens, resultHref } from '../app/src/data/reactions';
import type { Dataset } from '../app/src/data/schema';
import { verdict } from '../app/src/ui/challenge';
import { ROOT } from './integrity';

const read = <T>(p: string): T => JSON.parse(readFileSync(join(ROOT, p), 'utf8')) as T;
const data = buildData(read<Dataset<'compounds'>>('data/verified/compounds.json'), read<Dataset<'reactions'>>('data/verified/reactions.json'));
const reaction = (id: string) => data.reactions.find((r) => r.id === `reaction:${id}`)!;
const watch = (...ids: string[]) => ids.forEach((id) => discover(reaction(id), data));
const done = () => challengesDone(readDiscoveries(), data).map((c) => c.id);

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  return () => vi.unstubAllGlobals();
});

describe('challenges', () => {
  it.each(CHALLENGES.filter(isClue).map((c) => [c.id, c] as const))('%s is a verified clue that hides its answer', (_, c) => {
    const compound = data.compounds.get(c.make)!;
    expect(makeable(data)).toContain(compound);
    const fact = clueFact(compound, c.record)!;
    expect(isRenderable(fact)).toBe(true);
    const shown = blanked(String(fact.value), compound.name.value);
    expect(shown.toLowerCase()).not.toContain(compound.name.value.toLowerCase());
    // With a question of its own, the statement needs no blank.
    if (c.ask) expect(String(fact.value).toLowerCase()).toContain(/make (.+)\?/.exec(c.ask)![1]);
    else expect(shown).toContain(BLANK);
  });

  it.each(CHALLENGES.filter(isClue).map((c) => [c.id, c] as const))('%s has a hint that never gives the answer', (_, c) => {
    const compound = data.compounds.get(c.make)!;
    expect(c.hint).not.toBe(c.record);
    const fact = clueFact(compound, c.hint)!;
    expect(isRenderable(fact)).toBe(true);
    const shown = blanked(String(fact.value), compound.name.value).toLowerCase();
    expect(shown).toContain(BLANK);
    // Nor any element in it: "sodium", "oxygen".
    for (const symbol of Object.keys(parseFormula(compound.formula.value)!)) {
      const name = [...data.compounds.values()].find((x) => x.element === `element:${symbol}`)!.name.value;
      expect(shown).not.toContain(name.toLowerCase());
    }
  });

  it('start undone, and are all done, with every badge, once everything has been watched', () => {
    expect(done()).toEqual([]);
    expect(badges({}, data).filter(earned)).toEqual([]);
    for (const r of data.reactions) discover(r, data);
    expect(done()).toEqual(CHALLENGES.map((c) => c.id));
    expect(badges(readDiscoveries(), data).filter((b) => !earned(b))).toEqual([]);
  });

  it('count water twice only for two different ways', () => {
    watch('hydrogen-oxygen', 'hydrogen-oxygen');
    expect(done()).not.toContain('water-twice');
    watch('methane-oxygen');
    expect(done()).toContain('water-twice');
  });

  it('report what one combination completed', () => {
    const before = readDiscoveries();
    watch('sodium-chlorine');
    expect(newlyDone(before, readDiscoveries(), data)).toEqual({ challenges: 1, badges: ['First compound'] });
    const again = readDiscoveries();
    watch('sodium-chlorine');
    expect(newlyDone(again, readDiscoveries(), data)).toEqual({ challenges: 0, badges: [] });
  });

  it('give nothing for breaking apart a compound that was never made', () => {
    watch('water-splitting');
    const back = () => earned(badges(readDiscoveries(), data).find((b) => b.name === 'There and back')!);
    expect(back()).toBe(false);
    watch('hydrogen-oxygen');
    expect(back()).toBe(true);
  });
});

it('links every entry to its own result page', () => {
  for (const r of data.reactions) {
    const tokens = resultHref(r, data).replace('#/combine/', '').split('+').map(decodeURIComponent);
    expect(findEntries(fromTokens(tokens, data).ids, data).map((x) => x.id)).toContain(r.id);
  }
});

describe('the verdict on a result page', () => {
  const challenge = (id: string) => CHALLENGES.find((c) => c.id === id)!;
  const of = (id: string, before: Discoveries, now: Discoveries, ...rs: string[]) => verdict(challenge(id), rs.map(reaction), before, now, data);
  const seen = (...ids: string[]): Discoveries => {
    watch(...ids);
    return readDiscoveries();
  };

  it('is right at once, and done once it has been watched', () => {
    expect(of('sunblock', {}, {}, 'zinc-oxygen')).toMatchObject({ right: true, done: false });
    expect(of('sunblock', {}, seen('zinc-oxygen'), 'zinc-oxygen')).toMatchObject({ right: true, done: true });
  });

  it('says what a wrong answer made instead', () => {
    expect(of('sunblock', {}, {}, 'iron-oxygen')).toMatchObject({ right: false, text: expect.stringContaining('iron(III) oxide') });
    expect(of('sunblock', {}, {}).right).toBe(false);
    expect(of('sunblock', {}, {}, 'helium-oxygen').text).toBe('Nothing is made here.');
  });

  it('is right when one of two results fits', () => expect(of('fizz', {}, {}, 'carbon-oxygen', 'carbon-oxygen-monoxide').right).toBe(true));

  it('counts two ways, and not the same way twice', () => {
    expect(of('water-twice', {}, {}, 'hydrogen-oxygen').text).toContain('1 of 2');
    const one = seen('hydrogen-oxygen');
    expect(of('water-twice', {}, one, 'hydrogen-oxygen').text).toContain('find another');
    expect(of('water-twice', one, one, 'hydrogen-oxygen')).toMatchObject({ right: false, title: 'Already counted' });
    expect(of('water-twice', one, seen('methane-oxygen'), 'methane-oxygen').done).toBe(true);
  });
});

describe('journal backup', () => {
  const day = '2026-12-29';
  const journal: Discoveries = { 'compound:cid-5234': day, 'reaction:sodium-chlorine': day };

  it('comes back exactly as it was', () => {
    const plan = planRestore(makeBackup(journal), {});
    expect(plan.journal).toEqual(journal);
    expect(plan.question).toContain('1 compound comes back, 1 combination comes back');
    expect(planRestore(makeBackup(journal), journal).question).toBeNull();
  });

  it('says what would be lost', () => {
    const { question } = planRestore(makeBackup(journal), { 'compound:cid-5234': '2026-12-30', 'compound:cid-962': day, 'compound:cid-280': day });
    expect(question).toContain('1 compound goes back to the date in the backup');
    expect(question).toContain('2 compounds that aren’t in the backup are deleted');
    expect(question).toContain('back up first');
  });

  it.each([
    ['not json', /damaged/],
    ['null', /isn’t an AtomiTron backup/],
    ['{"app":"rockid","version":1}', /from RockID/],
    ['{"app":"atomitron","version":2,"journal":{}}', /newer/],
    ['{"app":"atomitron","version":1,"journal":[]}', /missing/],
    ['{"app":"atomitron","version":1,"journal":{"x":"y"}}', /Nothing in that backup/],
  ])('refuses %s', (text, why) => expect(() => planRestore(text, journal)).toThrow(why));

  it('leaves out lines it can’t read', () => {
    const text = JSON.stringify({ app: 'atomitron', version: 1, journal: { ...journal, 'compound:cid-1': 5, '<b>': day } });
    const plan = planRestore(text, {});
    expect(plan.journal).toEqual(journal);
    expect(plan.question).toContain('2 lines');
  });

  it('is named for the app and the day', () => expect(backupName(new Date(2026, 0, 5))).toBe('atomitron-journal-2026-01-05.json'));
});
