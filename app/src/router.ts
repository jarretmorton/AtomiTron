// Hash routing (#/table, #/element/Na, #/combine/Na+Cl, #/journal, #/settings). GitHub Pages has
// no fallback for single-page apps, so path-based routes would 404 on reload.

import { views, type Route } from './views';

const DEFAULT: Route = 'table';
/** Which header button is highlighted for each route. */
const TAB: Record<Route, string> = { table: 'table', element: 'table', combine: 'table', journal: 'journal', settings: 'settings' };

function parse(hash: string): { route: Route; params: string[] } {
  const [name, ...params] = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const route = name && Object.hasOwn(views, name) ? (name as Route) : DEFAULT;
  return { route, params };
}

export function startRouter(outlet: HTMLElement): void {
  const page = document.getElementById('page'); // what scrolls, under the banner; never the window
  const dock = document.getElementById('dock'); // the bar under the page, filled by the table
  let first = true;
  const render = () => {
    const { route, params } = parse(location.hash);
    document.title = 'AtomiTron — explore the elements';
    dock?.replaceChildren();
    outlet.replaceChildren(views[route](params));
    for (const tab of document.querySelectorAll<HTMLAnchorElement>('.tab')) {
      if (tab.dataset.route === TAB[route]) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    // Move focus to the new view for screen readers, except on first load.
    if (!first) outlet.focus({ preventScroll: true });
    // At the start, focus the page itself so the arrow keys scroll it straight away.
    else page?.focus({ preventScroll: true });
    first = false;
    page?.scrollTo(0, 0);
  };
  window.addEventListener('hashchange', render);
  render();
}
