// Route table. Journal is a placeholder until phase 4. Settings is behind
// the gear, the last header button.

import { combineView } from './views/combine';
import { elementView } from './views/element';
import { settingsView } from './views/settings';
import { tableView } from './views/table';

function placeholder(title: string, body: string, phase: number): () => HTMLElement {
  return () => {
    const section = document.createElement('section');
    section.className = 'placeholder';
    const h1 = document.createElement('h1');
    h1.textContent = title;
    const p = document.createElement('p');
    p.textContent = body;
    const note = document.createElement('p');
    note.className = 'coming';
    note.textContent = `Coming in phase ${phase}.`;
    section.append(h1, p, note);
    return section;
  };
}

export const views = {
  // #/table/Na opens the table with sodium picked, ready to combine.
  table: (params: string[]) => tableView(params[0]),
  element: (params: string[]) => elementView(params[0]),
  // The full result, #/combine/Na+Cl. With nothing after it (an old link), the table.
  combine: (params: string[]) => (params[0] ? combineView(params[0]) : tableView()),
  journal: placeholder('Journal', 'Every compound you discover and every hypothesis you write is collected here.', 4),
  settings: () => settingsView(),
} satisfies Record<string, (params: string[]) => HTMLElement>;

export type Route = keyof typeof views;
