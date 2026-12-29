// Challenges and badges (spec 3.4), worked out from the journal's list each
// time. Nothing about them is stored, so a restored journal has them right
// away. Badge targets are fixed numbers, so adding reactions never takes an
// earned badge back.

import { CHALLENGES, isClue, type Challenge } from '../content/challenges';
import { parseFormula } from './chemistry';
import { compoundsMade, makeable, type Discoveries } from './discoveries';
import { isRenderable } from './facts';
import type { ReactionData } from './reactions';
import type { Reaction } from './schema';

export interface Badge {
  name: string;
  how: string;
  have: number;
  need: number;
}

const reactionsSeen = (seen: Discoveries, data: ReactionData): Reaction[] => data.reactions.filter((r) => r.id in seen);

/** How far a challenge has come. */
export function challengeProgress(c: Challenge, seen: Discoveries, data: ReactionData): { have: number; need: number } {
  if (isClue(c)) return { have: Number(c.make in seen), need: 1 };
  const have = reactionsSeen(seen, data).filter((r) => answers(c, r, seen, data)).length;
  return { have: Math.min(have, c.count), need: c.count };
}

/** Whether a combination is what a challenge asks for, before it has been watched. */
export function answers(c: Challenge, r: Reaction, seen: Discoveries, data: ReactionData): boolean {
  if (isClue(c)) return compoundsMade(r, data).some((x) => x.id === c.make);
  return c.match(r, (id) => id.startsWith('compound:') && id in seen);
}

export function challengesDone(seen: Discoveries, data: ReactionData): Challenge[] {
  return CHALLENGES.filter((c) => {
    const { have, need } = challengeProgress(c, seen, data);
    return have >= need;
  });
}

export function badges(seen: Discoveries, data: ReactionData): Badge[] {
  const made = makeable(data).filter((c) => c.id in seen);
  const watched = reactionsSeen(seen, data);
  const done = challengesDone(seen, data).length;
  /** How many of the values of a checked fact have turned up, once each. */
  const kinds = (pick: (r: Reaction) => unknown) => new Set(watched.map(pick).filter(Boolean)).size;
  const oxygen = made.filter((c) => isRenderable(c.formula) && 'O' in (parseFormula(c.formula.value) ?? {})).length;
  const list: Badge[] = [
    { name: 'First compound', how: 'Make a compound.', have: made.length, need: 1 },
    { name: '5 compounds', how: 'Make 5 different compounds.', have: made.length, need: 5 },
    { name: '15 compounds', how: 'Make 15 different compounds.', have: made.length, need: 15 },
    { name: '30 compounds', how: 'Make 30 different compounds.', have: made.length, need: 30 },
    {
      name: 'Energy both ways',
      how: 'See a reaction that gives energy out, and one that takes it in.',
      have: kinds((r) => r.energy?.direction && isRenderable(r.energy.direction) && r.energy.direction.value),
      need: 2,
    },
    {
      name: 'Two kinds of bond',
      how: 'See an ionic bond form, and a covalent one.',
      have: kinds((r) => r.bonding && isRenderable(r.bonding.type) && r.bonding.type.value !== 'metallic' && r.bonding.type.value),
      need: 2,
    },
    { name: 'Oxygen collector', how: 'Make 8 different compounds with oxygen in them.', have: oxygen, need: 8 },
    {
      name: 'There and back',
      how: 'Make a compound, then break the same one apart.',
      have: watched.filter((r) => r.kind === 'reaction' && r.inputs.length === 1 && r.inputs[0]! in seen).length,
      need: 1,
    },
    { name: 'No reaction', how: 'Find 3 pairs that don’t react.', have: watched.filter((r) => r.kind === 'no-reaction').length, need: 3 },
    { name: '5 challenges', how: 'Do 5 challenges.', have: done, need: 5 },
    { name: '10 challenges', how: 'Do 10 challenges.', have: done, need: 10 },
  ];
  return list.map((b) => ({ ...b, have: Math.min(b.have, b.need) }));
}

export const earned = (b: Badge) => b.have >= b.need;

/** What one more combination completed: how many challenges, and which badges. */
export function newlyDone(before: Discoveries, after: Discoveries, data: ReactionData): { challenges: number; badges: string[] } {
  const had = new Set(badges(before, data).filter(earned).map((b) => b.name));
  return {
    challenges: challengesDone(after, data).length - challengesDone(before, data).length,
    badges: badges(after, data).filter((b) => earned(b) && !had.has(b.name)).map((b) => b.name),
  };
}
