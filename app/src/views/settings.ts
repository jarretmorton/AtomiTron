// Settings (behind the gear, always the last header button). Appearance
// (light or dark) lives here rather than in the header, and About sits at the bottom.

import { el } from '../ui/fact';
import { backupSection } from './backup-section';
import { THEME_OPTIONS, currentTheme, setTheme } from '../theme';

function themePicker(): HTMLElement {
  const wrap = el('div', 'unit-picker theme-picker');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Appearance');
  const buttons = THEME_OPTIONS.map(({ value, name }) => {
    const b = el('button', 'unit-btn', name);
    b.type = 'button';
    b.dataset.value = value;
    b.addEventListener('click', () => {
      setTheme(value);
      sync();
    });
    return b;
  });
  const sync = () => {
    const now = currentTheme();
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.value === now));
  };
  sync();
  wrap.append(...buttons);
  return wrap;
}

export function settingsView(): HTMLElement {
  const section = el('section', 'settings-view');
  const h1 = el('h1', undefined, 'Settings');

  const look = el('div');
  look.append(
    el('h2', undefined, 'Appearance'),
    themePicker(),
    el('p', 'fact-note', 'System follows this device’s setting.'),
  );

  // About is always last in Settings, folded.
  const about = el('details', 'about');
  const sources = el('p', 'about-sources');
  const link = (href: string, name: string) => {
    const a = el('a', undefined, name);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  };
  sources.append(
    'Every fact links to its source: ',
    link('https://pubchem.ncbi.nlm.nih.gov/', 'PubChem'),
    ', ',
    link('https://webbook.nist.gov/', 'NIST Chemistry WebBook'),
    ', or ',
    link('https://chem.libretexts.org/', 'LibreTexts Chemistry'),
    '.',
  );
  about.append(
    el('summary', undefined, 'About'),
    el('p', undefined, `AtomiTron v${__APP_VERSION__}`),
    el('p', 'fact-note', 'Tap the AtomiTron name at the top to reload and get the newest version.'),
    sources,
  );

  section.append(h1, look, backupSection(), about);
  return section;
}
