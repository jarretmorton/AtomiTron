// Combine mode's full result (spec 3.3): whether the substances picked on the
// table react, and why: a stage with its cards, then three sections. Everything shown is a verified fact with its citation, a
// value derived from verified facts (the summary, the energy and its
// working, the diagram), or an explanation with its own verification record.
// A combination AtomiTron has no entry for says exactly that: it never
// claims that nothing happens.

import { icon } from '../ui/icons';
import { CONCEPTS } from '../content/concepts';
import { parseFormula } from '../data/chemistry';
import { findBySymbol, loadElement } from '../data/elements';
import { isRenderable } from '../data/facts';
import {
  energyWorking,
  findEntries,
  fromTokens,
  loadReactions,
  pickables,
  resultHref,
  substanceFor,
  type EnergyTerm,
  type ReactionData,
} from '../data/reactions';
import type { Compound, Fact, Phase, Range, Reaction } from '../data/schema';
import { bondDiagram, planBond, type AtomInfo, type BondPlan } from '../ui/bond-diagram';
import { challengeVerdict } from '../ui/challenge';
import { citation, conceptNote, el, factRow } from '../ui/fact';
import { num } from '../ui/format';
import { reactionStage } from '../ui/stage';
import { summaryCards } from '../ui/summary';
import { PHOTOS } from '../content/media';
import { beforeAfter, crystal3d, hasCrystal, energyHill, energyScale, formulaNode, hasModel, molecule3d, photosFor, pubchemDrawing } from '../ui/visuals';

const PHASE: Record<Phase, string> = { s: 's', l: 'l', g: 'g' };

function statement(f: Fact): HTMLElement | null {
  if (!isRenderable(f)) return null;
  const li = el('li', 'statement');
  li.append(String(f.value), ' ', citation(f.source.url, f.source.via));
  return li;
}

function statements(facts: Fact[] | undefined): HTMLElement | null {
  const items = (facts ?? []).map(statement).filter((x): x is HTMLElement => x !== null);
  if (!items.length) return null;
  const ul = el('ul', 'statements');
  ul.append(...items);
  return ul;
}

function nameOf(c: Compound | undefined): string {
  return c && isRenderable(c.name) ? c.name.value : '?';
}

// ---- Result ---------------------------------------------------------------------------

function layer(title: string, ...children: (Node | null)[]): HTMLDetailsElement {
  const d = el('details', 'layer');
  // ?layers=open (development only) opens every layer, for screenshots.
  d.open = import.meta.env.DEV && location.search.includes('layers=open');
  const s = el('summary', undefined);
  s.append(title, icon('toggle', 20));
  d.append(s, ...children.filter((c): c is Node => c !== null));
  return d;
}

function hazardBox(r: Reaction): HTMLElement | null {
  const why = statements(r.hazard?.why);
  if (!why) return null;
  const box = el('aside', 'hazard-box');
  box.setAttribute('aria-label', 'Hazard');
  const badge = el('p', 'hazard-badge');
  badge.append(icon('warning', 20), 'Hazard: why this is dangerous');
  box.append(badge, why);
  return box;
}

function equation(r: Reaction, data: ReactionData): HTMLElement {
  const p = el('p', 'equation');
  const side = (list: Reaction['reactants']) => {
    (list ?? []).forEach((s, i) => {
      if (i) p.append(' + ');
      if (s.coefficient > 1) p.append(`${s.coefficient} `);
      const c = data.compounds.get(s.substance);
      p.append(formulaNode(c && isRenderable(c.formula) ? c.formula.value : '?'), el('span', 'phase', `(${PHASE[s.phase]})`));
    });
  };
  side(r.reactants);
  p.append(' → ');
  side(r.products);
  return p;
}

function enthalpyText(v: number | Range): string {
  return typeof v === 'number' ? `${num(v)} kJ` : `${num(v.min)} to ${num(v.max)} kJ`;
}

function workingTerm(t: EnergyTerm): HTMLElement {
  const li = el('li', 'working-term');
  const v = t.fact.value;
  const value = typeof v === 'number' ? num(v) : `${num(v.min)} to ${num(v.max)}`;
  li.append(`${t.coefficient} × `, formulaNode(isRenderable(t.compound.formula) ? t.compound.formula.value : '?'), `(${PHASE[t.phase]}): `);
  li.append(el('strong', undefined, `${value} kJ/mol`));
  if (t.fact.qualifier) li.append(' ', el('span', 'badge-qualifier', t.fact.qualifier));
  li.append(' ', citation(t.fact.source.url, t.fact.source.via));
  return li;
}

/** The equation, which way the energy goes and what starts it, then the sum. */
function workOutEnergy(r: Reaction, data: ReactionData, scale: number): (HTMLElement | null)[] {
  const out: (HTMLElement | null)[] = [equation(r, data), energyHill(r, scale)];
  const dir = r.energy?.direction;
  if (dir && isRenderable(dir)) {
    const concept = dir.value === 'exothermic' ? CONCEPTS.exothermic : CONCEPTS.endothermic;
    out.push(factRow('Energy', dir, { show: (f) => ({ text: f.value === 'exothermic' ? 'Exothermic' : 'Endothermic' }), concept }));
  }
  const trigger = r.energy?.trigger;
  if (trigger && isRenderable(trigger)) out.push(el('h4', undefined, 'What starts it'), statements([trigger]));
  const h = r.energy?.enthalpy;
  if (!h || !isRenderable(h)) {
    if (r.energy?.unavailable) out.push(el('p', 'note', `No reaction energy: ${r.energy.unavailable}`));
    return out;
  }
  const row = factRow('Reaction energy (ΔH)', h, { show: (f) => ({ text: enthalpyText(f.value as number | Range) }) });
  if (row) out.push(row);
  const w = energyWorking(r, data);
  if (w) {
    const box = el('div', 'working');
    box.append(el('p', undefined, 'How it’s worked out: the formation energies of what’s made, minus those of what you start with, each times its number in the equation.'));
    const list = (title: string, terms: EnergyTerm[]) => {
      const ul = el('ul', 'working-list');
      ul.append(...terms.map(workingTerm));
      box.append(el('p', 'working-head', title), ul);
    };
    list('What’s made:', w.products);
    list('What you start with:', w.reactants);
    box.append(el('p', 'working-result', `ΔH = ${enthalpyText(h.value as number | Range)}, rounded to the precision of the least precise value.`));
    if ([...w.products, ...w.reactants].some((t) => t.fact.value === 0)) box.append(conceptNote(CONCEPTS.formationZero));
    box.append(conceptNote(CONCEPTS.enthalpySign));
    out.push(box);
  }
  return out;
}

/** Everything known about a substance. The journal shows it too, under a heading of its own. */
export function substanceCard(c: Compound, where: 'result' | 'journal' = 'journal'): HTMLElement {
  const card = el('div', 'substance');
  const onResult = where === 'result';
  if (onResult) {
    const head = el('h3', undefined);
    head.append(formulaNode(isRenderable(c.formula) ? c.formula.value : '?'));
    card.append(head);
  }
  // What it looks like as a structure: PubChem's drawing, and a 3D model you
  // can turn (molecules) or a small crystal (salts with a verified statement).
  // The result page's cards already show the model, or the drawing where there is none.
  const visuals = el('div', 'visual-row');
  const model = hasModel(c) || hasCrystal(c);
  if (!c.element && (model || !onResult)) visuals.append(pubchemDrawing(c)); // pure elements have no drawing in the bundle
  if (model && !onResult) visuals.append((molecule3d(c) ?? crystal3d(c))!);
  if (visuals.childElementCount) card.append(visuals);
  // A state worked out by code says how (rule state-at-room-temperature).
  const derived = c.standardState.derivation?.inputs.length;
  const stateHow = derived
    ? derived === 1
      ? 'Worked out from its melting point: it melts above room temperature (25 °C).'
      : 'Worked out from its melting and boiling points, against room temperature (25 °C).'
    : undefined;
  for (const row of [
    factRow('Name', c.name),
    factRow('State at room temperature', c.standardState, { detail: stateHow }),
    factRow('Melting point', c.meltingPoint),
    factRow('Boiling point', c.boilingPoint),
    onResult ? null : factRow('What it looks like', c.appearance), // already in the before-and-after row
  ]) {
    if (row) card.append(row);
  }
  const uses = statements(c.uses);
  if (uses) card.append(el('h4', undefined, 'What it is used for'), uses);
  const hz = c.hazards.filter((x) => isRenderable(x.statement) && isRenderable(x.reportedBy));
  if (hz.length) {
    const ul = el('ul', 'statements ghs');
    for (const x of hz) {
      const li = el('li', 'statement');
      li.append(el('span', 'ghs-code', x.code), ` ${x.statement.value} `, el('span', 'fact-note', `(reported by ${num(x.reportedBy.value)}% of notifiers)`), ' ',
        citation(x.statement.source.url, x.statement.source.via));
      ul.append(li);
    }
    card.append(el('h4', undefined, 'Hazard statements (GHS)'), ul);
  }
  return card;
}

async function atomInfo(symbol: string): Promise<AtomInfo | undefined> {
  const row = findBySymbol(symbol);
  if (!row) return undefined;
  const e = await loadElement(row);
  const shells = e.atom.shells;
  const valence = e.valenceElectrons;
  if (!shells || !valence || !isRenderable(shells) || !isRenderable(valence) || !e.classification || !isRenderable(e.classification)) return undefined;
  return { symbol, shells: shells.value as number[], valence: valence.value as number, metal: e.classification.value === 'Metal' };
}

/** The electron plan for a reaction with one product, when the data fits one. */
async function bondFor(r: Reaction, data: ReactionData): Promise<BondPlan | null> {
  const type = r.bonding?.type;
  if (!type || !isRenderable(type) || r.products?.length !== 1) return null;
  const product = data.compounds.get(r.products[0]!.substance);
  if (!product || !isRenderable(product.formula)) return null;
  const formula = parseFormula(product.formula.value);
  if (!formula) return null;
  const infos = new Map<string, AtomInfo | undefined>();
  for (const s of Object.keys(formula)) infos.set(s, await atomInfo(s));
  return planBond(type.value, formula, (s) => infos.get(s));
}

function shellsList(r: Reaction, data: ReactionData): HTMLElement | null {
  // The electron shells of each element in the product, from the element pages.
  const product = r.products?.length === 1 ? data.compounds.get(r.products[0]!.substance) : undefined;
  const formula = product && isRenderable(product.formula) ? parseFormula(product.formula.value) : null;
  if (!formula) return null;
  const box = el('div', 'shell-list');
  for (const s of Object.keys(formula)) {
    const row = findBySymbol(s);
    if (!row) continue;
    const slot = el('div', undefined);
    box.append(slot);
    loadElement(row).then((e) => {
      const f = factRow(`${row.name}: electrons in each shell`, e.atom.shells, { show: (x) => ({ text: (x.value as number[]).join(', ') }) });
      if (f) slot.replaceWith(f);
    });
  }
  return box;
}

function entryView(r: Reaction, data: ReactionData, scale: number): HTMLElement {
  const art = el('article', 'card entry');
  art.append(el('h2', undefined, r.title));
  // The stage keeps its place while it loads, so the page doesn't jump.
  const stageSlot = el('div', 'stage-slot');
  const hz = hazardBox(r);
  art.append(stageSlot);
  const reacts = r.kind !== 'no-reaction';
  const product = r.products?.length === 1 ? data.compounds.get(r.products[0]!.substance) : undefined;
  const bond = bondFor(r, data);
  // Without a stage, the sentence it ends on is shown in its place.
  const noStage = () => stageSlot.replaceWith(...[reacts ? statements(r.summary.slice(0, 1)) : null].filter((n) => n !== null));
  bond
    .then((plan) =>
      reactionStage(r, {
        data,
        energyMax: scale,
        bond: plan,
        info: atomInfo,
        photo: PHOTOS.find((p) => p.endsStage && p.reactions.includes(r.id.slice('reaction:'.length))),
        lattice: !!product && hasCrystal(product),
        summary: reacts ? summaryCards(r, data, scale) : undefined,
      }),
    )
    .then((stage) => (stage ? stageSlot.replaceWith(stage) : noStage()))
    .catch(noStage);

  const photos = photosFor(r);
  if (!reacts) {
    if (hz) art.append(hz);
    art.append(statements(r.summary) ?? el('p', undefined, ''), el('h3', undefined, 'Why'), statements(r.whyNot) ?? el('p'));
    if (photos) art.append(photos);
    return art;
  }

  // The stage ends on the first sentence of the summary; the others go here.
  const more = statements(r.summary.slice(1));
  if (more) art.append(more);
  if (hz) art.append(hz);
  if (photos) art.append(photos);

  // Only where the bond has been checked against a source.
  const bt = r.bonding?.type;
  if (bt && isRenderable(bt)) {
    const diagramSlot = el('div', 'diagram-slot');
    bond.then((plan) => {
      if (plan && product) diagramSlot.replaceWith(bondDiagram(plan, `How the electrons move when ${nameOf(product)} forms`));
      else diagramSlot.remove();
    }, () => diagramSlot.remove());
    art.append(layer('Why the atoms join', factRow('Kind of bond', bt), statements(r.bonding?.why), diagramSlot, shellsList(r, data)));
  }

  const made = (r.products ?? []).map((s) => data.compounds.get(s.substance)).filter((c): c is Compound => !!c);
  art.append(layer('Meet the substances', beforeAfter(r, data.compounds), ...made.map((c) => substanceCard(c, 'result'))));
  art.append(layer('Work out the energy', ...workOutEnergy(r, data, scale)));
  return art;
}

function resultView(tokens: string[], data: ReactionData): HTMLElement {
  const page = el('section', 'combine-view');
  const nav = el('nav', 'element-nav');
  const back = el('a', 'nav-btn', '← Table');
  back.href = '#/table';
  nav.append(back);
  page.append(nav);

  const { ids, unknown } = fromTokens(tokens, data);
  const picked = el('p', 'picked');
  for (const id of ids) {
    const c = substanceFor(id, data);
    const parts = [formulaNode(c && isRenderable(c.formula) ? c.formula.value : id), el('span', 'chip-name', nameOf(c))];
    if (id.startsWith('element:')) {
      const link = el('a', 'chip selected');
      link.href = `#/element/${id.slice('element:'.length)}`;
      link.append(...parts, el('span', undefined, '›'));
      link.setAttribute('aria-label', `Open ${nameOf(c)}`);
      picked.append(link);
    } else {
      const chip = el('span', 'chip selected'); // compounds have no page of their own
      chip.append(...parts);
      picked.append(chip);
    }
  }
  page.append(el('h1', 'visually-hidden', 'Result'), picked);

  const found = unknown.length ? [] : findEntries(ids, data);
  // What was made can go straight into the next combination.
  const items = new Map(pickables(data).map((p) => [p.id, p]));
  const made = found.flatMap((r) => (r.products ?? []).map((x) => data.compounds.get(x.substance)?.element ?? x.substance));
  const next = [...new Set(made)].flatMap((id) => (ids.includes(id) ? [] : (items.get(id) ?? [])));
  if (next.length) {
    const row = el('span', 'keep-going');
    row.append(el('span', 'hint-label', 'Keep going with'));
    for (const p of next) {
      const a = el('a', 'chip');
      a.href = `#/table/${encodeURIComponent(p.token)}`;
      a.append(formulaNode(p.formula), el('span', 'chip-name', p.name));
      row.append(a);
    }
    picked.append(row);
  }
  const challenge = challengeVerdict(found, data, page);
  if (challenge) page.append(challenge);
  if (!found.length) {
    const card = el('article', 'card entry');
    card.append(
      el('h2', undefined, 'Not in AtomiTron’s list yet'),
      el('p', undefined, 'AtomiTron only shows reactions whose facts have been checked against their sources, and this combination isn’t one of them yet. That doesn’t mean nothing happens.'),
    );
    const near = ids.length ? data.reactions.filter((r) => ids.every((i) => r.inputs.includes(i)) || r.inputs.every((i) => ids.includes(i))) : [];
    if (near.length) {
      card.append(el('h3', undefined, 'Close to what you picked'));
      const ul = el('ul', 'link-list');
      for (const r of near.slice(0, 8)) {
        const li = el('li');
        const a = el('a', undefined, r.title);
        a.href = resultHref(r, data);
        li.append(a);
        ul.append(li);
      }
      card.append(ul);
    }
    page.append(card);
    return page;
  }
  if (found.length > 1) page.append(el('p', 'note', `AtomiTron has ${found.length} entries for this combination: what forms depends on the conditions.`));
  const scale = energyScale(data.reactions);
  for (const r of found) page.append(entryView(r, data, scale));
  document.title = `${found.map((r) => r.title).join(' · ')} — AtomiTron`;
  return page;
}

export function combineView(picked: string): HTMLElement {
  const outlet = el('div');
  outlet.append(el('p', 'loading', 'Loading reactions…'));
  loadReactions()
    .then((data) => {
      outlet.replaceChildren(resultView(picked.split('+').filter(Boolean), data));
    })
    .catch(() => outlet.replaceChildren(el('p', 'error', 'Couldn’t load the reactions. Check the connection and try again.')));
  return outlet;
}
