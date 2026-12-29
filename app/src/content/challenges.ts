// The journal's optional challenges (spec 3.4). A clue is a verified statement
// about the compound to make, named by its record id, with the compound's name
// blanked out: no fact is written here. A goal only asks for something to be
// found in the app. Nothing here may say how a reaction is done.

import type { Compound, Reaction } from '../data/schema';

interface Clue {
  id: string;
  /** The compound to make. */
  make: string;
  /** The record id of the statement that describes it. */
  record: string;
  /**
   * The record id of a second statement, shown when Hint is tapped, with the
   * name blanked out too. A hint never gives the answer or names an element in
   * it (Jarret, 2026-12-29).
   */
  hint: string;
  /** Asked above the statement. Its words must be in the statement. */
  ask?: string;
}

interface Goal {
  id: string;
  ask: string;
  /** How many different combinations have to match. */
  count: number;
  match: (r: Reaction, madeBefore: (id: string) => boolean) => boolean;
}

export type Challenge = Clue | Goal;
export const isClue = (c: Challenge): c is Clue => 'make' in c;

/** The words a clue shows in place of the compound's name. */
export const BLANK = '_____';

/** The statement with the compound's name blanked out, wherever it stands. */
export function blanked(statement: string, name: string): string {
  const literal = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return statement.replace(new RegExp(literal, 'gi'), BLANK);
}

/** The statements that a compound's page shows about what it's like and what it's for. */
export const clueFact = (c: Compound, record: string) =>
  [...(c.uses ?? []), ...(c.appearance ? [c.appearance] : [])].find((f) => f.verification.recordId === record);

const WATER = 'compound:cid-962';

/** Easier ones first. */
export const CHALLENGES: Challenge[] = [
  { id: 'salt', make: 'compound:cid-5234', record: 'cid-5234.uses.0', hint: 'cid-5234.appearance', ask: 'Can you make salt?' },
  { id: 'fizz', make: 'compound:cid-280', record: 'cid-280.uses.0', hint: 'cid-280.uses.1' },
  { id: 'no-reaction', ask: 'Find two elements that don’t react with each other.', count: 1, match: (r) => r.kind === 'no-reaction' && r.inputs.every((i) => i.startsWith('element:')) },
  { id: 'reddish-brown', make: 'compound:cid-518696', record: 'cid-518696.appearance', hint: 'cid-518696.uses.0' },
  { id: 'sunblock', make: 'compound:cid-3007857', record: 'cid-3007857.uses.0', hint: 'cid-3007857.appearance' },
  { id: 'break-apart', ask: 'Break a compound apart.', count: 1, match: (r) => r.kind === 'reaction' && r.inputs.length === 1 },
  { id: 'cooking-gas', make: 'compound:cid-297', record: 'cid-297.uses.0', hint: 'cid-297.uses.1' },
  { id: 'cleaners', make: 'compound:cid-222', record: 'cid-222.uses.1', hint: 'cid-222.uses.0' },
  { id: 'takes-energy', ask: 'Find a reaction that takes energy in.', count: 1, match: (r) => r.energy?.direction?.value === 'endothermic' },
  { id: 'water-twice', ask: 'Make water in two different ways.', count: 2, match: (r) => !!r.products?.some((p) => p.substance === WATER) },
  { id: 'build-on', ask: 'Combine a compound you’ve made with something else, and get a reaction.', count: 1, match: (r, made) => r.kind === 'reaction' && r.inputs.length > 1 && r.inputs.some(made) },
  { id: 'caramel', make: 'compound:cid-5793', record: 'cid-5793.uses.2', hint: 'cid-5793.appearance' },
  { id: 'crayons', make: 'compound:cid-10112', record: 'cid-10112.uses.1', hint: 'cid-10112.uses.2' },
  { id: 'washing-powder', make: 'compound:cid-25517', record: 'cid-25517.uses.2', hint: 'cid-25517.uses.1' },
];
