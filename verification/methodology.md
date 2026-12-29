# How AtomiTron verifies facts

> **Status: approved 2026-11-11 (phase 2).** Where a rule is based on
> measured evidence, the evidence is given. Changes to these rules need the
> project owner's approval.
>
> One rule is marked *(deferred)*: how approximate and qualified values are
> handled (section 5) will be revisited. Until then they're left out.

AtomiTron is a chemistry reference for a young learner, so a wrong fact is the
worst possible bug. This document explains where every fact comes from, how it
is checked, what counts as a match, and what happens when a fact can't be
verified. It covers elements. Compounds and reactions are added in phase 3.

## 1. The rules

1. **Every displayed fact cites one of three sites:** PubChem
   (`pubchem.ncbi.nlm.nih.gov`), the NIST Chemistry WebBook
   (`webbook.nist.gov`), or LibreTexts Chemistry (`chem.libretexts.org`).
2. **Every fact has a verification record** in [records/](records/), with the
   claimed value, the source URL, the value retrieved, and a pass or fail
   result with a timestamp.
3. **Nothing unverified ships.** A fact that fails is retried once with fresh
   retrieval. If it still fails, it's left out and listed in the release report.
   We never fill a gap with a guess.
4. **The build enforces this.** The test suite checks every fact in
   `data/verified/` against its record before the app can deploy.

## 2. Where element facts come from

Each element fact comes from the data on that element's PubChem page, through
PubChem's PUG View API
(`https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/element/{Z}/JSON`). The
citation in the app links to the matching section of the page, for example
`https://pubchem.ncbi.nlm.nih.gov/element/11#section=Melting-Point`, so a tap
lands on the value itself.

PubChem collects element data from several original contributors and names
the contributor for each value. We record that name with each fact and show it
as "PubChem, from Jefferson Lab":

| Contributor | Used for |
|---|---|
| IUPAC Commission on Isotopic Abundances and Atomic Weights (CIAAW) | Standard atomic weights, isotope abundances |
| NIST Physical Measurement Laboratory | Atomic weights, isotope masses and abundances |
| Atomic Mass Data Center, IAEA (NUBASE) | Half-lives of every known isotope; isotope masses as a tiebreak |
| Jefferson Lab, U.S. Department of Energy | Melting and boiling points, density, state, period and group, history, uses |
| Los Alamos National Laboratory | Electron configuration, melting and boiling points, history, uses |
| PubChem Elements | Electronegativity (Pauling scale) |

**LibreTexts Chemistry reference table A1**
([Atomic Electron Configurations](https://chem.libretexts.org/Ancillary_Materials/Reference/Reference_Tables/Atomic_and_Molecular_Properties/A1%3A_Atomic_Electron_Configurations))
is a second, independent contributor for electron configurations:
- It agrees with Los Alamos on every element both cover *(retrieved
  2026-12-29)*. Until December 2026 they disagreed on lawrencium, and
  PubChem's nitrogen page had no configuration.
- Los Alamos writes every subshell out. The app shortens the inner ones to
  the noble-gas core (`[Ar] 3d10 4s2 4p3`), shows the source's own spelling
  beside it, and the build checks the two mean the same.

**Not used: PubChem's periodic-table summary**
(`/rest/pug/periodictable/JSON`). It disagrees with PubChem's own element
pages. It gives technetium's atomic weight as 96.90636, where every
contributor on the technetium page gives [98]. It gives oganesson 295.216,
where the page gives 294. It also has no units.

### Field by field

| Field | PubChem section | Primary contributor | Method |
|---|---|---|---|
| Atomic number, symbol, name | Identifiers | PubChem | extract |
| Period, group | Element Period Number, Element Group Number | Jefferson Lab | extract |
| Atomic weight | Atomic Weight | IUPAC CIAAW | extract |
| Electron configuration | Electron Configuration | Los Alamos, cross-checked with LibreTexts A1 | extract |
| Electronegativity | Electronegativity | PubChem Elements (Pauling) | extract |
| State at room temperature | Physical Description | Jefferson Lab | extract |
| Metal, non-metal or semi-metal | Element Classification | Jefferson Lab | extract (predicted for Z >= 100, section 9) |
| Melting point, boiling point | Melting Point, Boiling Point | Jefferson Lab | extract, cross-checked (section 5) |
| Density | Density | Jefferson Lab | extract |
| Isotopes: mass number, mass, abundance | Isotope Mass and Abundance | IUPAC CIAAW, NIST | extract |
| Longest-lived isotope (radioactive elements) | Atomic Mass, Half Life, and Decay | AMDC (NUBASE) | extract (section 8) |
| Protons, electrons, neutrons, electrons per shell, valence electrons | derived from the facts above | — | derive (section 7) |
| Discovery year and story, uses | History, Uses | Jefferson Lab, Los Alamos | agent |

## 3. Three ways a fact is checked

The method used for each fact is recorded in its verification record.

- **extract (code):** a numeric or short structured value is read by code from
  PubChem's structured data and compared with the claimed value. No AI model
  is involved. Code is exact and repeatable, and anyone can re-run it without
  an API key.
- **agent (verifier agents):** a written statement, such as a sentence about
  how an element was discovered, is judged by verifier agents. They check
  whether the cited section supports it. The record stores a short excerpt
  of the supporting passage, kept under 25 words: a citation, not a copy.
- **derive (code):** a value calculated from other verified facts, such as a
  neutron count, is computed by a named rule and recomputed by the build on
  every run (section 7).

### How agent-checked text works *(added with the pilot, 2026-11-12, for review)*

Written statements (an element's history and uses, and the short
explanations beside its numbers) go through five steps. The prompts are in
[pipeline/prompts/](../pipeline/prompts/), and the code is
[pipeline/text_facts.py](../pipeline/text_facts.py).

1. **Sources (code).** The History and Uses passages are taken from each
   element's PubChem page, and the LibreTexts pages from the explanations'
   links. Full passages stay in a local cache. Only short excerpts are ever
   published.
2. **Drafting (one agent).** Short plain-language statements are written,
   each resting on a single cited passage, with a word-for-word excerpt of at
   most 25 words. A discovery year is given only if the passages agree on it.
3. **Code checks before verification.** A statement is sent back without
   verification if:
   - its passage isn't a History or Uses passage for that element
   - its excerpt isn't word for word in the passage
   - it fails the safety screen: no numbers in uses, only stated years in
     history, at most 25 words, and no words that signal operational or
     hazardous content (weapons, poisons, quantities, "heat to", "mix with",
     and so on)
4. **Verification (three independent agents).** Each verifier sees only the
   statements and the passages, not the drafter's excerpts or the other
   verifiers' answers. It marks each statement supported or not, with its
   own word-for-word excerpt. *(Approved 2026-11-13)* A statement that
   presents part of a list as the whole answer is **not supported**, even
   when everything it says is true. For example, it might give two of a
   name's three origins, or some of the people who discovered something. A
   partial list can mislead by omission. Examples aren't covered by this
   rule: "X is used to make Y", or "including Y and Z", doesn't claim to be
   the whole list. The first API run applied the rule to examples of uses as
   well, so its scope was narrowed the same day.
5. **Evaluation (code).** A statement passes only if all three verifiers
   support it, and every one of their excerpts is found word for word in the
   passage. Anything else is left out and listed in the run's report.

The build gate then requires three agreeing runs and evidence on every
agent-checked record, and it repeats the number screen on the shipped text.
Each run's drafts, claims, verdicts and report are kept in
`verification/agent-runs/`.

## 4. What counts as a match

| Kind of value | Match rule |
|---|---|
| Integers (atomic number, period, group, mass number) | Exactly equal |
| Atomic weight, isotope mass | Equal to the source's stated digits. The source's uncertainty notation (the `(2)` in `22.989 769 28(2)`) is recorded but not displayed |
| Two contributors' numbers | If either states an uncertainty, they agree when they differ by no more than the stated uncertainties combined (a bare number counts as ± half its last digit). For example, 18.998 403 162(5) agrees with 18.998403163(6). Without stated uncertainties, the shorter value must be the longer one correctly rounded: 22.99 agrees with 22.98976928, but 63.6 doesn't agree with 63.546 |
| A number against an interval | The number lies within the interval rounded to the number's own precision. Los Alamos's 14.01 agrees with nitrogen's [14.006 43, 14.007 28] |
| Atomic weight given as an interval | Both ends equal. Stored as a range, which is *not* marked uncertain, because it varies in nature |
| Melting point, boiling point (°C) | Equal to the primary contributor's value, which must be corroborated (section 5) |
| Density, electronegativity | Equal to the source's stated digits |
| Electron configuration | Same subshell occupancy after parsing, rather than string equality, so `[Ar]4s13d10` and `[Ar] 3d10 4s1` match. The app lists subshells shell by shell. Where the source orders them differently, its own spelling is stored and shown beside the value, and the build checks the two mean the same *(added after checkpoint 1)* |
| Text (state, history, uses) | All three verifier runs agree the cited section supports every part of the statement |

**Temperatures** are stored in °C, using the value the contributor itself
states in °C (Jefferson Lab gives K, °C and °F).

The app can show them in °C, °F, K or °R (Rankine); the reader picks in a
setting. Converting is exact arithmetic, because the four scales are defined
in terms of each other:
- K = °C + 273.15
- °F = °C × 9/5 + 32
- °R = K × 9/5

A converted value keeps the same number of decimal places as the stored value,
so it never claims more precision than the source. When the unit shown isn't
the one the source states, the fact says so (for example "converted from
97.8 °C"), so the number can still be checked against the cited page.

## 5. When contributors disagree

**Evidence.** We compared contributors across all 118 elements (retrieved
2026-11-10):

| | Melting point | Boiling point |
|---|---|---|
| Elements with two or more contributors | 102 | 91 |
| Disagree by more than 0.5 °C | 20 | 30 |
| Disagree by more than 1 °C | 18 | 28 |
| Disagree by more than 10 °C | 4 | 25 |

Some disagreements are plainly errors in one contributor's data:
- Krypton's boiling point appears as +153.415 °C, which has lost its minus sign.
- Neon's melting point appears as both −248.59 °C and −258.59 °C, apparently a
  typo in one of them.
- Radium's boiling point differs by 597 °C between contributors.

No contributor is right in every case, so a fixed "trust this one first" rule
isn't safe.

**Rule.**

1. **Two or more contributors agree within the tolerance:** ship the primary
   contributor's value. The record keeps the corroborating value.
   - **Tolerance:** 1 °C for melting and boiling points. That absorbs rounding
     and small measurement differences (hydrogen's two melting points are
     0.18 °C apart) but catches real conflicts.
   - Numbers other than temperatures are compared by the rules in section 4.
2. **They disagree beyond the tolerance:**
   - If the NIST Chemistry WebBook (also on the whitelist) has the value and
     it matches exactly one contributor within tolerance, ship that
     contributor's value.
   - NIST's value is kept in the fact's verification record as the
     corroboration.
   - For a melting point, NIST's triple point counts as well, since for
     these substances it is within a hair of the melting point.
   - Otherwise the value is left out and listed in the release report.
3. **Only one contributor gives the value:** ship it only if it passes the
   consistency checks in section 6.

**IUPAC CIAAW values.** CIAAW defines the standard atomic weights,
and it is the IUPAC body for isotopic composition, so its values are
authoritative.
- **An atomic weight** still needs at least one agreeing contributor. Older
  values elsewhere are noted in the record but don't block it. For example,
  Los Alamos still lists titanium as 47.88, where CIAAW gives 47.867(1).
- **Isotope abundances** from CIAAW stand even when NIST carries an older
  evaluation, but the set must pass the abundance-sum check (section 6).
  IUPAC revised ytterbium's composition with new measurements, while NIST
  has the earlier figures.
- **Isotope masses** that disagree are settled by the IAEA mass table on the
  same PubChem page. If it doesn't settle them, the mass is left out.

**Approximate values *(deferred)*.** A value written as approximate ("~817 °C",
"about 7 g/cm³") can't be checked to any precision. It isn't used to
corroborate anything, and on its own it's left out.

**Qualified values *(deferred)*.** Some values apply only to one form or
condition, such as white phosphorus, diamond, or a sublimation point. For
now, if any contributor qualifies a value, it's left out and listed. Showing
qualified values with their qualifier is a later improvement.

**Configurations that disagree.** If the two configuration contributors
disagree, the configuration is left out. The element still ships with
everything that isn't disputed. Its atom shows the nucleus and the electron
count, but not how the electrons are arranged in shells, and there's no
valence count.

This applied only to lawrencium, until Los Alamos changed its value in
December 2026 to match LibreTexts ([Rn] 5f14 7s2 7p1). LibreTexts still says
"probably", so the app shows it as predicted.

## 6. Consistency checks

These checks run in code and catch errors no single comparison can. Any
failure stops the fact from shipping.

- The electron configuration holds exactly as many electrons as the atomic
  number. The build checks this on every run.
- The melting point is below the boiling point, unless the value is marked
  as a sublimation.
- The state at room temperature (25 °C) fits the temperatures:
  - Solid means the melting point is above 25 °C.
  - Liquid means the melting point is below 25 °C and the boiling point is
    above it.
  - Gas means the boiling point is below 25 °C.

  Krypton's sign-flipped boiling point fails this check.
- A predicted state is left out when the predicted melting or boiling range
  rules it out *(added 2026-12-29, for review)*. Oganesson is "Expected to be
  a Gas" from one contributor, but predicted to boil above 160 °C by another.
- Where a contributor states a temperature in more than one unit (Jefferson
  Lab gives K, °C and °F), the figures agree with each other after exact
  conversion, to within that contributor's rounding.
- Natural isotope abundances add up to 1, within their stated uncertainty.
- A standard atomic weight lies between the masses of the lightest and
  heaviest natural isotopes.

## 7. Derived values

Some numbers on an element page aren't stated by any source directly. They
follow from other facts by a simple, standard rule. Each rule is written in
code ([app/src/data/derive.ts](../app/src/data/derive.ts)), the pipeline uses
it to compute the value, and the build recomputes it from the verified inputs
on every run. A derived fact's citation links to a LibreTexts page explaining
the rule, and its inputs link to their own sources.

*(Added after checkpoint 1, approved 2026-11-15.)* The checkpoint 1 spot
review found that shell and valence counts couldn't be confirmed from those
citations alone. So:
- **Shell counts cite LibreTexts reference table A1** wherever it covers the
  element (103 elements). The table prints the electrons in each shell, so
  the count can be read straight off the source. The derivation stays as a
  cross-check that the build recomputes, and a disagreement between the two
  drops the count. Elements 105 to 118 aren't in the table, so they keep the
  rule's explanation page as their citation.
- **The page shows the working** for shell and valence counts: each shell's
  subshells and their sum.

| Value | Rule |
|---|---|
| Protons | Equal to the atomic number |
| Electrons (neutral atom) | Equal to the atomic number |
| Neutrons | Mass number of the isotope drawn minus atomic number. **Never** from rounding the atomic weight: copper's 63.546 rounds to 64, but its most abundant isotope is copper-63, which has 34 neutrons, not 35 |
| Electrons per shell | Electrons in the configuration summed by shell number. Copper `[Ar] 3d10 4s1` gives 2, 8, 18, 1 |
| Valence electrons | The s and p electrons in the outermost shell, **for groups 1, 2 and 13 to 18 only**. Transition metals, lanthanides and actinides get no single number, because textbooks define it differently for them |

A derived value is uncertain exactly when one of its inputs is. Because an
uncertain value is never shown as a single number, a count calculated from a
*predicted* configuration (such as oganesson's valence electrons) isn't shown.

## 8. Which isotope the atom shows

The animated atom draws one specific isotope, and the page says which.

- **An element with natural isotopes:** the most abundant one, from the IUPAC
  or NIST abundance table.
- **An element with no natural isotopes** (such as technetium, promethium,
  and most elements heavier than bismuth): the longest-lived ground-state
  isotope in the AMDC (NUBASE) half-life table, ignoring excited isomers. The
  page shows its half-life. Only measured half-lives count, not estimates or
  bounds. When the runner-up's uncertainty overlaps the winner's (technetium-97
  and technetium-98 are 4.21 and 4.2 million years), the record says so.

The contributors' bracketed mass numbers aren't used for this. They disagree
for 11 elements (rutherfordium: 263 or 267, hassium: 270 or 277), because new
isotopes keep being discovered. The half-life table is one authoritative,
current list, and it applies the same rule to every element.

## 9. Uncertain and predicted values

A value the source marks as predicted, expected, estimated, extrapolated,
calculated or "probably" (as with superheavy elements) is stored with
`uncertain: true`.

Sources don't always mark predictions. Jefferson Lab lists
fermium through meitnerium as plain "Solid". Los Alamos gives tennessine a
plain boiling point of 610 °C, though nobody has ever made enough tennessine
to boil. So two rules apply whatever the source says:
- **Fermium (Z = 100) and heavier** have never been made in visible amounts.
  Their state, melting point, boiling point and density are always treated as
  predictions.
- **Rutherfordium (Z = 104) and heavier** have electron configurations that
  are calculated, not measured, so they are always treated as predictions.

- An uncertain value is **never shown as a single number** (spec 3.6).
  - When the source states a ± or a range, it's stored as a range. Oganesson's
    predicted boiling point of 450 ± 10 K becomes 166.85 to 186.85 °C. A
    prediction given only in kelvin is converted exactly, and the page shows
    the source's own figure beside it.
  - A predicted *number* with no stated uncertainty is left out. We won't
    invent a range.
- Predicted non-numbers, such as a predicted configuration or "Expected to be
  a Gas", are shown with an "uncertain" badge.
- Where PubChem has no value at all, the field is left out. The app says
  "PubChem lists no value" rather than implying the value doesn't exist.

## 10. Display

- The app may round a number for display (for example 22.98976928 to
  22.990), but it never shows more digits than the source states. The full
  value is one tap away.
- Each fact shows its citation link and its original contributor.

## 11. Records, retries and reports

- **Per-fact records:** `verification/records/elements/<Z>-<symbol>.json`.
  Each record holds:
  - the method, the claimed value and unit, and the source URL
  - the original contributor
  - the value retrieved, and for text facts the evidence excerpt
  - any tolerance applied, the result, and the time it was checked
  - consistency: how many runs were made and how many agreed
- **Consistency runs:** agent checks run three times, and all three must
  agree. Code checks are deterministic, so they run once.
- **Retry and drop:** a failed fact is retried once with fresh retrieval.
  If it still fails, it's dropped and listed in the release report with the
  reason. It doesn't go into a review queue (spec 10.4a).
- **Release report:** pass rates, coverage per field, and every dropped fact
  with its reason, published with each release.

## 12. Human spot reviews

At each checkpoint, a person checks about 25 randomly sampled facts by hand
against their sources. The sample is weighted toward derived values and
values that needed a tiebreak. Results and the human-agent agreement rate are
published in [spot-reviews/](spot-reviews/). Any disagreement triggers a
re-check of that fact's whole category.

## 13. Reproducing this

The extraction and derivation code, the agent prompts, and these rules are
all in this repository. The extract and derive checks need no API key.

The agent checks ran first as Claude Code subagents, as a prototype. The
reproducible path is [pipeline/agents_api.py](../pipeline/agents_api.py):
- **The same prompts** as the prototype, sent to Claude Opus 5.5 through the
  Claude API, with JSON answers in a fixed format.
- **Independent calls:** three separate verifier calls per group of
  statements, with no shared context.
- **The same code checks** around the calls.
- **A run record:** each run's `run.json` records the model that answered,
  the prompt version, every request ID, token use and estimated cost.

Anyone with an API key can re-run it with
`python -m pipeline.agents_api reverify <new run folder> <earlier run folder>`.
The project's own runs use the "Run verification" GitHub Actions workflow.
That workflow pushes its results to a branch for review, never straight to
the app.

## 14. Compounds and reactions

> **Phase 3.** The pipeline is `pipeline/compounds.py` (numbers, names,
> states and hazard statements, by code) and `pipeline/reaction_text.py`
> (text, through the Claude API, then assembly). The first full run
> (2026-11-16) verified 56 compounds and 46 of the 49 reactions. The app
> doesn't show them until the Combine screens are built.

### Substances

Every substance in a reaction is a **compound entry**, including elements as
they actually occur (chlorine gas Cl₂, sodium metal Na). Each is pinned to
two exact IDs: its PubChem CID and its NIST WebBook ID. Lookups are by ID,
never by name or formula, because those return the wrong entry too often
(a formula search for glucose returns eight sugars).

| Field | Source | Method |
|---|---|---|
| Name | PubChem | curated, and code checks it is one of PubChem's own names (synonyms) for that CID, ignoring case and spaces around brackets. Page titles aren't always the right name: CID 313, gaseous HCl, is titled "Hydrochloric Acid" |
| Formula | PubChem | extract. The app writes formulas the usual way (NaCl); the source's spelling (ClNa) is kept beside it, and the build checks both hold the same atoms |
| State at 25 °C | element pages; PubChem | derived by code where it can be (rule `state-at-room-temperature`, below): for an element from its verified melting and boiling points; for a compound from PubChem's melting points. Otherwise agent-checked: the sentence and its excerpt must both say "solid", "liquid" or "gas" (code check) |
| Melting point (compounds) | PubChem | extract, with its qualifier ("decomposes", "sublimes"). Values given only in °F are converted, with the source's spelling kept beside them |
| Formation enthalpy, per phase | NIST WebBook | extract, by exact ID (rules below) |
| Melting and boiling points, appearance | PubChem | extract or agent, with qualifiers (below) |
| Uses | PubChem | agent, same procedure and safety screen as element uses. Only for compounds: an element's uses are on its own page |
| Hazard statements | PubChem GHS classification | extract (rule below) |

### Formation enthalpies

- **Reviewed values first.** The WebBook marks values from evaluated
  compilations as "Review" (CODATA: Cox, Wagman et al. 1984; JANAF: Chase
  1998). A reviewed value is used when there is one.
- **Two reviews that agree** within their stated uncertainty, by the rule in
  section 4: the one that states its uncertainty is shown (CODATA).
- **Two reviews that differ** by more than that are shown as a range from
  one to the other, with the qualifier "reviewed sources differ" (decided
  2026-11-15). Magnesium oxide is the known case: −601.60 ± 0.30 and
  −601.24 kJ/mol. A reaction that uses the value gets an energy range,
  from the lowest possible sum to the highest.
- **Measurements that disagree,** with no review, are left out.
- **One review** ships as a single-source value.
- **No review, only measurements:** the value ships with the qualifier
  "single measurement" (or "measured values" where there are several that
  agree). Glucose is the known case (decided 2026-11-15).
- **No value:** the substance has no formation enthalpy, and any reaction
  that needs it ships without energy numbers and says so (decided
  2026-11-15). Calcium carbonate and zinc sulfide are the known cases.
- **Elements in their standard state** have a formation enthalpy of zero by
  definition. That is a derived fact (rule
  `zero-for-element-in-standard-state`) resting on the substance's verified
  standard state. It cites OpenStax *Chemistry 2e* section 5.3, "Enthalpy",
  on LibreTexts, which states the definition, and which is also the
  citation for the two rules below.
- **An element's state at 25 °C** is derived (rule
  `state-at-room-temperature`) from its verified melting and boiling points:
  solid if it melts above 25 °C, gas if it boils below, liquid in between.
  A melting point above 25 °C settles it alone, so an element whose boiling
  point was left out (aluminum, gold, lithium) is still a solid by code.
  The build checks the inputs are that element's own points. Where the
  melting point is missing (carbon, which sublimes), the state is
  agent-checked.
- **A compound's state** is derived from its PubChem melting points only to
  say "solid": every contributor's melting (or decomposition) point must be
  above 25 °C, and none may say otherwise. Otherwise it is agent-checked.
  A contributor whose entry describes a different substance can be left
  out, with the reason recorded in the reaction list and the record: CAMEO's
  glucose entry describes a watery liquid, a glucose solution (decided
  2026-11-16).
  The zero is only given for the element in that state.

### Reaction enthalpy

The reaction enthalpy is derived (rule `reaction-enthalpy`): each species'
formation enthalpy times its coefficient, products minus reactants, for the
equation as written.

- The arithmetic is done in whole numbers, so there is no floating-point
  drift.
- The result is rounded to the decimal places of the least precise input, so
  it never claims more precision than its inputs. An element's zero is exact
  and doesn't count.
- Exothermic or endothermic is derived from the sign (rule
  `energy-direction`).
- The app shows the arithmetic, with every input linked to its source.
- Where the WebBook lists a measured enthalpy for the same reaction (a
  combustion enthalpy, for example), the pipeline compares it with the
  calculated value as a cross-check.

### What the build checks for every reaction

- **Every species is a verified compound.**
- **The equation balances:** atoms are counted on both sides from the
  verified formulas.
- **The coefficients are the smallest whole numbers.**
- **The energy belongs to the equation:** the enthalpy's inputs are exactly
  the formation enthalpies of the equation's species, each in the species'
  phase and weighted by its coefficient. The build then recomputes the sum.
- **Missing energy is stated:** a reaction either has a derived enthalpy or
  says why it has none.

### Qualified values (decided 2026-11-15)

A value that holds only for a condition or form, or that the source marks as
approximate, carries a `qualifier` exactly as the source gives it: "sublimes",
"decomposes", "diamond", "about". The app never shows such a value without
its qualifier, and it is only cross-checked against values with the same
qualifier. This replaces the earlier rule that left these values out, for
elements as well as compounds.

### Reaction text

Each reaction gets short statements, drafted and verified like element
history and uses (section 3): one passage per statement, a word-for-word
excerpt of at most 25 words, three independent verifiers who must all
agree, and code checks first. The fields are the summary of what forms, the
bond type and why it forms, what starts the reaction, the hazard note, and
for a no-reaction pair, why nothing happens.

- **Sources:** the PubChem pages of the reaction's own substances
  (descriptions, reactivity and hazard sections), and five LibreTexts
  lessons: ionic bonds, covalent bonds, energy in chemical change,
  classifying reactions, and the activity series. A statement may cite only
  these.
- **The bond type** must be stated: the sentence and its excerpt must both
  contain "ionic" or "covalent" (code check). It is shown only together with
  at least one verified statement on why that bond forms.
- **No numbers** in any reaction text. The equation and the energy come from
  code and show their own numbers.
- **The first summary sentence is written by code** (rule
  `summary-from-equation`) from the verified names and the equation, so
  every entry has one: "Sodium and chlorine combine to make sodium chloride."
  For a no-reaction pair it says they "don't react under everyday
  conditions" (decided 2026-11-16), because the sources hedge: oxygen is
  "mostly unreactive" with gold, and platinum is "generally inert".
  Agent statements add only what you would notice (a flame, heat).
- **Pages per reaction:** the reaction list names LibreTexts pages that
  describe each reaction itself, where one exists (38 of 49). Each was
  fetched and checked to name the reaction's substances in the same
  sentences.

### Publishing

`reaction_text assemble` joins the numbers and the verified text. A
substance is published only with a state at room temperature; a reaction
only when all its substances are; a no-reaction pair only with at least one
verified statement on why nothing happens. What is held back is listed in
the run's `assembled.md`, and the build gate then checks everything again.

### Hazards

- **Statements** come from PubChem's GHS classification, as aggregated by the
  European Chemicals Agency (ECHA), which gives the share of notifiers for
  each code. A statement is shown only when more than half of them report it
  (decided 2026-11-15), with that share stored beside it.
- **"Why this is dangerous" notes** are agent-checked text, at textbook
  level. They have their own screen: they may say what can happen ("it can
  explode", "a poisonous gas"), but code rejects any digit and any word of
  how: amounts, concentrations, temperatures, equipment, steps, or verbs
  such as mix, add or pour.
- **What starts a reaction** names only the kind of trigger (heat, a spark, a
  catalyst). The build rejects any digit there too.
- **Thermite is left out** of the reaction list (decided 2026-11-15).

