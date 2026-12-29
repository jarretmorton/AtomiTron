// Settings → Journal backup: the same parts, order and words as the other
// apps' Library backup (Jarret's app style guide).

import { backupName, holds, makeBackup, planRestore, type RestorePlan } from '../data/backup';
import { readDiscoveries, writeDiscoveries } from '../data/discoveries';
import { el } from '../ui/fact';

const LAST = 'atomitron.lastBackup';

/**
 * Hands the file over; false if the share sheet was closed. An app on an
 * iPhone or iPad Home Screen has no downloads, so there it goes through the
 * share sheet (Save to Files).
 */
async function handOver(text: string, name: string): Promise<boolean> {
  const file = new File([text], name, { type: 'application/json' });
  if ((navigator as { standalone?: boolean }).standalone === true && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return false;
      // Refused for another reason: try a plain download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = el('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export function backupSection(): HTMLElement {
  const button = (text: string, cls = '') => {
    const b = el('button', `nav-btn ${cls}`.trim(), text);
    b.type = 'button';
    return b;
  };
  const row = (...kids: HTMLElement[]) => {
    const d = el('div', 'button-row');
    d.append(...kids);
    return d;
  };
  const back = button('Back up', 'main');
  const restore = button('Restore from backup');
  const file = el('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  const question = el('p');
  const yes = button('Restore', 'danger');
  const no = button('Cancel');
  const confirm = el('div', 'confirm-box');
  confirm.hidden = true;
  confirm.append(question, row(yes, no));
  const message = el('p', 'fact-note');
  message.setAttribute('role', 'status');
  const last = el('p', 'fact-note');
  const here = el('p', 'fact-note');

  const say = (text: string) => {
    message.textContent = text;
  };
  const refresh = () => {
    let when: string | null = null;
    try {
      when = localStorage.getItem(LAST);
    } catch {
      // storage blocked
    }
    last.textContent = `Last backup on this device: ${when ? new Date(when).toLocaleString() : 'never'}`;
    here.textContent = `This journal: ${holds(readDiscoveries())}`;
  };
  let pending: RestorePlan | null = null; // the restore waiting for a yes
  const close = () => {
    pending = null;
    confirm.hidden = true;
  };

  back.addEventListener('click', async () => {
    close();
    const name = backupName();
    back.disabled = true;
    try {
      if (!(await handOver(makeBackup(readDiscoveries()), name))) {
        say('No backup saved.');
        return;
      }
      try {
        localStorage.setItem(LAST, new Date().toISOString());
      } catch {
        // storage blocked: the file is still made
      }
      say(`Backup made: ${name}. Keep it somewhere other than this device.`);
    } catch {
      say('Couldn’t make the backup. Try again.');
    } finally {
      back.disabled = false;
      refresh();
    }
  });
  restore.addEventListener('click', () => {
    close();
    say('');
    file.value = ''; // so the same file can be picked again
    file.click();
  });
  file.addEventListener('change', async () => {
    const picked = file.files?.[0];
    if (!picked) return;
    try {
      const plan = planRestore(await picked.text(), readDiscoveries());
      if (plan.question === null) {
        say('The journal already matches that backup.');
        return;
      }
      question.textContent = plan.question;
      pending = plan;
      confirm.hidden = false;
      no.focus();
    } catch (e) {
      say((e as Error).message);
    }
  });
  no.addEventListener('click', () => {
    close();
    say('Nothing was changed.');
    restore.focus();
  });
  yes.addEventListener('click', () => {
    if (!pending) return;
    say(
      writeDiscoveries(pending.journal)
        ? `Restored ${holds(pending.journal)}.`
        : 'This browser couldn’t store the backup. It may be out of space. Nothing was changed.',
    );
    close();
    refresh();
    restore.focus();
  });

  refresh();
  const section = el('section', 'settings-part');
  section.append(
    el('h2', undefined, 'Journal backup'),
    el('p', undefined, 'One file with every compound and combination in the journal. Challenges and badges come back with them.'),
    row(back, restore),
    file,
    confirm,
    message,
    last,
    here,
  );
  return section;
}
