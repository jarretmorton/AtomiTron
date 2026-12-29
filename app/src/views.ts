// Route table. Settings is behind the gear, the last header button.

import { combineView } from './views/combine';
import { elementView } from './views/element';
import { journalView } from './views/journal';
import { settingsView } from './views/settings';
import { tableView } from './views/table';

export const views = {
  // #/table/Na opens the table with sodium picked, ready to combine.
  table: (params: string[]) => tableView(params[0]),
  element: (params: string[]) => elementView(params[0]),
  // The full result, #/combine/Na+Cl. With nothing after it (an old link), the table.
  combine: (params: string[]) => (params[0] ? combineView(params[0]) : tableView()),
  // #/journal, #/journal/challenges and #/journal/badges.
  journal: (params: string[]) => journalView(params[0]),
  settings: () => settingsView(),
} satisfies Record<string, (params: string[]) => HTMLElement>;

export type Route = keyof typeof views;
