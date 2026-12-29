// Journal backup (spec 3.7): the journal as a file, and the way back. It works
// like the Library backup in RockID, Addonaut and DinnerCart (Jarret's app
// style guide): restoring makes the journal match the file exactly, says what
// would change first, and changes everything or nothing.

import type { Discoveries } from './discoveries';

const VERSION = 1;
const APP = 'atomitron';
const OTHER_APPS: Record<string, string> = { dinnercart: 'DinnerCart', rockid: 'RockID', addonaut: 'Addonaut' };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const pad = (n: number) => String(n).padStart(2, '0');

export const backupName = (now = new Date()) => `${APP}-journal-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;

export function makeBackup(seen: Discoveries, now = new Date()): string {
  return `${JSON.stringify({ app: APP, version: VERSION, exportedAt: now.toISOString(), journal: seen }, null, 1)}\n`;
}

const isCompound = (id: string) => id.startsWith('compound:');

export function holds(seen: Discoveries): string {
  const ids = Object.keys(seen);
  const compounds = ids.filter(isCompound).length;
  return `${plural(compounds, 'compound')} and ${plural(ids.length - compounds, 'combination')}`;
}

export interface RestorePlan {
  journal: Discoveries;
  /** The question's text, or null when the journal already matches. */
  question: string | null;
}

const ID = /^(compound:cid-[1-9]\d*|reaction:[a-z0-9]+(-[a-z0-9]+)*)$/;
const validDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** What restoring this file would do. Throws, in words for the reader, when the file is no good. */
export function planRestore(text: string, now: Discoveries): RestorePlan {
  let data: { app?: unknown; version?: unknown; exportedAt?: unknown; journal?: unknown } | null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t an AtomiTron backup, or it’s damaged. Nothing was changed.');
  }
  if (data?.app !== APP) {
    const other = typeof data?.app === 'string' && Object.hasOwn(OTHER_APPS, data.app) ? OTHER_APPS[data.app] : '';
    throw new Error(other ? `That’s a backup from ${other}, not AtomiTron. Nothing was changed.` : 'That file isn’t an AtomiTron backup. Nothing was changed.');
  }
  if (!(typeof data.version === 'number' && data.version <= VERSION)) {
    throw new Error('That backup is from a newer AtomiTron. Tap the app’s name to reload it, then try again.');
  }
  if (typeof data.journal !== 'object' || data.journal === null || Array.isArray(data.journal)) {
    throw new Error('That backup is damaged: its journal is missing. Nothing was changed.');
  }
  const all = Object.entries(data.journal);
  const journal: Discoveries = Object.fromEntries(all.filter((e): e is [string, string] => ID.test(e[0]) && validDay(e[1])));
  const bad = all.length - Object.keys(journal).length;
  if (bad && bad === all.length) throw new Error('Nothing in that backup can be read. Nothing was changed.');

  const changes: string[] = [];
  let loses = false;
  for (const [noun, mine] of [['compound', isCompound], ['combination', (id: string) => !isCompound(id)]] as const) {
    const file = Object.keys(journal).filter(mine);
    const add = (n: number, one: string, many: string) => {
      if (n) changes.push(`${plural(n, noun)} ${n === 1 ? one : many}`);
    };
    const changed = file.filter((id) => id in now && now[id] !== journal[id]).length;
    const removed = Object.keys(now).filter((id) => mine(id) && !(id in journal)).length;
    add(file.filter((id) => !(id in now)).length, 'comes back', 'come back');
    add(changed, 'goes back to the date in the backup', 'go back to the dates in the backup');
    add(removed, 'that isn’t in the backup is deleted', 'that aren’t in the backup are deleted');
    loses ||= changed + removed > 0;
  }
  if (!changes.length) return { journal, question: null };
  const made = new Date(typeof data.exportedAt === 'string' ? data.exportedAt : NaN);
  return {
    journal,
    question: [
      `${Number.isNaN(made.getTime()) ? 'This backup' : `The backup from ${made.toLocaleString()}`} holds ${holds(journal)}.`,
      `Restoring makes the journal match it exactly: ${changes.join(', ')}.`,
      bad ? `${plural(bad, 'line')} in the file can’t be read and will be left out.` : '',
      loses ? 'To keep what’s here now, cancel and back up first.' : '',
    ].filter(Boolean).join(' '),
  };
}
