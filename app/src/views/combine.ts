// Combine mode's full result (spec 3.3): whether the substances picked on the
// table react, and why, in five layers. Everything shown is a verified fact with its citation, a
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
import { PHOTOS } from '../content/media';
import { beforeAfter, crystal3d, hasCrystal, energyHill, energyScale, formulaNode, molecule3d, photosFor, pubchemDrawing } from '../ui/visuals';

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

function layer(n: number, title: string, open: boolean, ...children: (Node | null)[]): HTMLDetailsElement {
  const d = el('details', 'layer');
  // ?layers=open (development only) opens every layer, for screenshots.
  d.open = open || (import.meta.env.DEV && location.search.includes('layers=open'));
  const s = el('summary', undefined);
  s.append(el('span', 'layer-n', String(n)), ` ${title}`, icon('toggle', 20));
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

function realChemistry(r: Reaction, data: ReactionData): HTMLElement[] {
  const out: HTMLElement[] = [equation(r, data)];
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
export function substanceCard(c: Compound, heading = true): HTMLElement {
  const card = el('div', 'substance');
  if (heading) {
    const head = el('h3', undefined);
    head.append(formulaNode(isRenderable(c.formula) ? c.formula.value : '?'));
    card.append(head);
  }
  // What it looks like as a structure: PubChem's drawing, and a 3D model you
  // can turn (molecules) or a small crystal (salts with a verified statement).
  const visuals = el('div', 'visual-row');
  if (!c.element) visuals.append(pubchemDrawing(c)); // pure elements have no drawing in the bundle
  const model = molecule3d(c) ?? crystal3d(c);
  if (model) visuals.append(model);
  card.append(visuals);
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
    factRow('What it looks like', c.appearance),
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
  if (hz) art.append(hz);
  const product = r.products?.length === 1 ? data.compounds.get(r.products[0]!.substance) : undefined;
  const bond = bondFor(r, data);
  bond
    .then((plan) =>
      reactionStage(r, {
        data,
        energyMax: scale,
        bond: plan,
        info: atomInfo,
        photo: PHOTOS.find((p) => p.endsStage && p.reactions.includes(r.id.slice('reaction:'.length))),
        lattice: !!product && hasCrystal(product),
      }),
    )
    .then((stage) => (stage ? stageSlot.replaceWith(stage) : stageSlot.remove()))
    .catch(() => stageSlot.remove()); // the layers below hold every fact without it

  if (r.kind === 'no-reaction') {
    art.append(statements(r.summary) ?? el('p', undefined, ''), el('h3', undefined, 'Why'), statements(r.whyNot) ?? el('p'));
    const photos = photosFor(r);
    if (photos) art.append(photos);
    return art;
  }

  const diagramSlot = el('div', 'diagram-slot');
  bond.then((plan) => {
    if (plan && product) diagramSlot.replaceWith(bondDiagram(plan, `How the electrons move when ${nameOf(product)} forms`));
    else diagramSlot.remove();
  }, () => diagramSlot.remove());
  art.append(layer(1, 'What happens', true, statements(r.summary), beforeAfter(r, data.compounds), photosFor(r)));

  const bt = r.bonding?.type;
  art.append(
    bt && isRenderable(bt)
      ? layer(2, 'The bond', false, factRow('Kind of bond', bt), statements(r.bonding?.why), diagramSlot, shellsList(r, data))
      : layer(2, 'The bond', false, el('p', 'note', 'The bond for this reaction hasn’t been checked against a source yet.')),
  );

  const dir = r.energy?.direction;
  const energy = layer(3, 'Energy', false, energyHill(r, scale));
  if (dir && isRenderable(dir)) {
    const concept = dir.value === 'exothermic' ? CONCEPTS.exothermic : CONCEPTS.endothermic;
    const row = factRow('Energy', dir, { show: (f) => ({ text: f.value === 'exothermic' ? 'Exothermic' : 'Endothermic' }), concept });
    if (row) energy.append(row);
  } else if (r.energy?.unavailable) {
    energy.append(el('p', 'note', r.energy.unavailable));
  }
  const trigger = r.energy?.trigger;
  if (trigger && isRenderable(trigger)) energy.append(el('h4', undefined, 'What starts it'), statements([trigger])!);
  art.append(energy);

  const made = (r.products ?? []).map((s) => data.compounds.get(s.substance)).filter((c): c is Compound => !!c);
  art.append(layer(4, made.length > 1 ? 'The new substances' : 'The new substance', false, ...made.map((c) => substanceCard(c))));
  art.append(layer(5, 'The real chemistry', false, ...realChemistry(r, data)));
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
