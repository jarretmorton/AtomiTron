"""Text facts (history, uses, explanations): code checks around the agents.

    python -m pipeline.text_facts claims   RUN_DIR   # drafts.json -> claims.json
    python -m pipeline.text_facts evaluate RUN_DIR   # claims + 3 verdicts -> facts
    python -m pipeline.text_facts changed-claims RUN_DIR  # statements whose passage was reworded
    python -m pipeline.text_facts apply-changed  RUN_DIR  # keep or remove those, by the 3 verdicts
    python -m pipeline.text_facts refill-claims RUN_DIR RECHECK_RUN  # drafts for the gaps -> claims.json
    python -m pipeline.text_facts apply-refill  RUN_DIR              # add those that pass
    python -m pipeline.text_facts drop-reviewed RUN_DIR             # remove what a review turned down

The agents (pipeline/prompts/) draft and judge. Code does everything that can
be checked mechanically (verification/methodology.md, section 3):
- every excerpt must appear word for word in the cited passage
- a passage must belong to the element and section the claim is about
- the safety screen: no numbers in uses, and only stated years in history
- a claim passes only if all three independent verifiers support it, each
  with a verbatim excerpt

Passing element facts go to data/text/elements/<Z>-<symbol>.json, which
pipeline.elements merges into the verified element files. Explanation records
go to verification/records/concepts.json. RUN_DIR keeps the drafts, claims,
verdicts and a report as the audit trail (short excerpts only, never the full
passages).
"""

from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

from .text_sources import OUT as SOURCES_DIR, normalize

ROOT = Path(__file__).resolve().parent.parent
TEXT_DIR = ROOT / "data" / "text" / "elements"
CONCEPT_RECORDS = ROOT / "verification" / "records" / "concepts.json"
RUNS = 3
VERIFIER = "Claude Code subagents (claude-opus-5-5): 1 drafter, 3 independent verifiers; prototype run"
MAX_EXCERPT_WORDS = 25

# Words that signal operational or hazardous content. A match sends the claim
# back rather than to the verifiers (spec 4: textbook level only).
SCREEN = re.compile(
    r"\b(weapon|bomb|explosive|explode|poison|toxic gas|drug|overdose|recipe|mix(ed|ing)? with|"
    r"heat(ed|ing)? to|dissolve|grams?|liters?|litres?|milli|percent|concentrat)\w*",
    re.I,
)


def load_json(path: Path):
    return json.loads(path.read_text("utf-8"))


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def sources() -> dict[str, dict]:
    return {p["id"]: p for p in load_json(SOURCES_DIR / "sources.json")}


def verbatim(excerpt: str | None, passage: dict) -> bool:
    if not excerpt or "..." in excerpt or "…" in excerpt:
        return False
    e = normalize(excerpt)
    return 0 < len(e.split()) <= MAX_EXCERPT_WORDS and e in passage["text"]


def year_stated(value, excerpt: str) -> bool:
    """A discovery year must be stated in the excerpt itself: the number, or
    the word "ancient" for "Ancient". "Known from prehistoric times" doesn't
    state "ancient times". Verifiers were inconsistent on that paraphrase,
    so code decides it (methodology section 3)."""
    text = normalize(excerpt or "").lower()
    return "ancient" in text if value == "Ancient" else re.search(rf"\b{value}\b", text) is not None


def screen(kind: str, text: str) -> str | None:
    """Why a statement fails the safety screen, or None if it passes."""
    if SCREEN.search(text):
        return f"safety screen: {SCREEN.search(text).group(0)!r}"
    digits = re.sub(r"\b1\d{3}\b|\b20\d{2}\b", "", text) if kind == "story" else text
    if re.search(r"\d", digits):
        return "safety screen: numbers aren't allowed here" if kind == "uses" else "safety screen: only years may be numbers"
    if len(text.split()) > 25:
        return "longer than 25 words"
    return None


# ---- claims -------------------------------------------------------------------


def build_claims(run: Path, with_concepts: bool = False) -> None:
    src = sources()
    drafts = load_json(run / "drafts.json")["elements"]
    claims, rejected = [], []
    names = {p["element"]: p["elementName"] for p in src.values() if "element" in p}

    def take(cid: str, text: str, item: dict, kind: str, element: str) -> None:
        p = src.get(item.get("passage", ""))
        heading = "History" if kind in ("story", "year") else "Uses"
        if p is None or p.get("element") != element or p.get("heading") != heading:
            rejected.append((cid, f"cites {item.get('passage')!r}, not a {heading} passage for {element}"))
        elif not verbatim(item.get("excerpt"), p):
            rejected.append((cid, "drafter's excerpt isn't word for word in the passage"))
        elif kind != "year" and (why := screen(kind, text)):
            rejected.append((cid, why))
        elif kind == "year" and not year_stated(item["value"], item["excerpt"]):
            rejected.append((cid, f"the drafter's excerpt doesn't state {item['value']!r}"))
        else:
            claims.append({"id": cid, "text": text, "passage": p["id"]})

    for sym, d in drafts.items():
        name = names.get(sym, sym)
        y = d.get("discoveryYear")
        if y:
            text = (f"{name} has been known since ancient times." if y["value"] == "Ancient"
                    else f"{name} was discovered or first isolated in {y['value']}.")
            take(f"{sym}.discoveryYear", text, y, "year", sym)
        for kind in ("story", "uses"):
            for i, item in enumerate(d.get(kind, [])):
                take(f"{sym}.{kind}.{i}", item["text"].strip(), item, kind, sym)

    # The explanations have their own records; an element run leaves them
    # alone unless asked, so one verifier's change of mind about a published
    # explanation can't sink a whole element run.
    if with_concepts:
        claims += load_json(SOURCES_DIR / "claims-concepts.json")
    write_json(run / "claims.json", claims)
    write_json(run / "rejected-before-verification.json", [{"id": c, "reason": r} for c, r in rejected])
    print(f"{len(claims)} claims for verification ({len(rejected)} rejected by code first) -> {run / 'claims.json'}")


def concept_claims(run: Path) -> None:
    """Claims for the explanation sentences that are new or reworded: those
    without a passing record for their exact text and page. Explanations
    that already have one are left alone."""
    src = sources()
    have = {r["id"]: r for r in load_json(CONCEPT_RECORDS)["items"]} if CONCEPT_RECORDS.exists() else {}
    claims = []
    for c in load_json(SOURCES_DIR / "claims-concepts.json"):
        r = have.get(c["id"])
        if not (r and r["result"] == "pass" and r["claimedValue"] == c["text"] and r["sourceUrl"] == src[c["passage"]]["url"]):
            claims.append(c)
    run.mkdir(parents=True, exist_ok=True)
    write_json(run / "claims.json", claims)
    write_json(run / "drafts.json", {"elements": {}})
    write_json(run / "rejected-before-verification.json", [])
    print(f"{len(claims)} explanation(s) to verify: {[c['id'] for c in claims]}")


# ---- evaluate -----------------------------------------------------------------


def judge(claims: dict[str, dict], src: dict[str, dict], verdicts: list[dict], years: dict) -> dict[str, dict]:
    """A claim passes only when every verifier supports it with an excerpt
    that is word for word in its passage. `years` holds the stated year of
    each discovery-year claim, by claim id."""
    results = {}
    for cid, claim in claims.items():
        passage = src[claim["passage"]]
        agreeing, excerpts, reasons = 0, [], []
        for n, v in enumerate(verdicts, 1):
            got = v.get(cid)
            if not got:
                reasons.append(f"verifier {n}: no verdict")
            elif got.get("verdict") != "supported":
                reasons.append(f"verifier {n}: {got.get('reason', 'not supported')}")
            elif not verbatim(got.get("excerpt"), passage):
                reasons.append(f"verifier {n}: excerpt isn't word for word in the passage")
            elif cid in years and not year_stated(years[cid], got["excerpt"]):
                reasons.append(f"verifier {n}: excerpt doesn't state {years[cid]!r} (code check)")
            else:
                agreeing += 1
                excerpts.append(normalize(got["excerpt"]))
        results[cid] = {"claim": claim, "passage": passage, "agreeing": agreeing,
                        "excerpt": excerpts[0] if excerpts else None, "reasons": reasons,
                        "pass": agreeing == RUNS}
    return results


def agent_record(rid: str, entity: str, field: str, value, r: dict, checked_at: str, verifier: str, run: Path) -> dict:
    trail = run.relative_to(ROOT).as_posix() if run.is_relative_to(ROOT) else run.name
    p = r["passage"]
    return {
        "id": rid,
        "subject": {"entity": entity, "field": field},
        "method": "agent",
        "claimedValue": value,
        "unit": None,
        "sourceUrl": p["url"],
        "upstream": p["contributor"],
        "retrievedValue": r["excerpt"],
        "evidence": r["excerpt"],
        "result": "pass",
        "checkedAt": checked_at,
        "consistency": {"runs": RUNS, "agreeing": r["agreeing"]},
        "verifier": verifier,
        "notes": f"prompts: pipeline/prompts/; audit trail: {trail}",
    }


def agent_fact(value, rid: str, r: dict) -> dict:
    p = r["passage"]
    return {"value": value, "unit": None, "uncertain": False,
            "source": {"url": p["url"], "retrieved": p["retrieved"], "via": p["contributor"]},
            "verification": {"status": "pass", "recordId": rid}}


def evaluate(run: Path) -> None:
    src = sources()
    claims = {c["id"]: c for c in load_json(run / "claims.json")}
    drafts = load_json(run / "drafts.json")["elements"]
    verdicts = [load_json(run / f"verdicts-{i}.json")["claims"] for i in range(1, RUNS + 1)]
    checked_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    # API runs name their model and prompt version in run.json; the subagent
    # prototype runs predate that file.
    meta = run / "run.json"
    verifier = load_json(meta).get("verifier", VERIFIER) if meta.exists() else VERIFIER

    years = {f"{sym}.discoveryYear": d["discoveryYear"]["value"] for sym, d in drafts.items() if d.get("discoveryYear")}
    results = judge(claims, src, verdicts, years)

    def record(rid, entity, field, value, r) -> dict:
        return agent_record(rid, entity, field, value, r, checked_at, verifier, run)

    # Element text facts, renumbered so only passing statements remain.
    TEXT_DIR.mkdir(parents=True, exist_ok=True)
    for sym, d in drafts.items():  # empty for a concepts-only retry run
        p0 = next(p for p in src.values() if p.get("element") == sym)
        out = {"element": f"element:{sym}", "discovery": None, "uses": [], "records": []}
        story = []
        y = results.get(f"{sym}.discoveryYear")
        year = None
        if y and y["pass"]:
            value = d["discoveryYear"]["value"]
            year = agent_fact(value, f"{sym}.discovery.year", y)
            out["records"].append(record(f"{sym}.discovery.year", f"element:{sym}", "/discovery/year", value, y))
        for i in range(len(d.get("story", []))):
            r = results.get(f"{sym}.story.{i}")
            if r and r["pass"]:
                rid = f"{sym}.discovery.story.{len(story)}"
                story.append(agent_fact(r["claim"]["text"], rid, r))
                out["records"].append(record(rid, f"element:{sym}", f"/discovery/story/{len(story) - 1}", r["claim"]["text"], r))
        for i in range(len(d.get("uses", []))):
            r = results.get(f"{sym}.uses.{i}")
            if r and r["pass"]:
                rid = f"{sym}.uses.{len(out['uses'])}"
                out["uses"].append(agent_fact(r["claim"]["text"], rid, r))
                out["records"].append(record(rid, f"element:{sym}", f"/uses/{len(out['uses']) - 1}", r["claim"]["text"], r))
        if story:
            out["discovery"] = {"story": story, **({"year": year} if year else {})}
        elif year:
            # The schema needs a story to hold a year; keep the year's record out too.
            out["records"] = [x for x in out["records"] if x["id"] != f"{sym}.discovery.year"]
        write_json(TEXT_DIR / f"{p0['z']:03d}-{sym}.json", out)

    # Explanation sentences.
    # Merge by id, so a retry run for some sentences keeps the others' records.
    existing = {r["id"]: r for r in load_json(CONCEPT_RECORDS)["items"]} if CONCEPT_RECORDS.exists() else {}
    for cid, r in results.items():
        if cid.startswith("concept."):
            existing.pop(cid, None)
            if r["pass"]:
                existing[cid] = record(cid, f"concept:{cid.split('.', 1)[1]}", "/text", r["claim"]["text"], r)
    write_json(CONCEPT_RECORDS, {"schemaVersion": 4, "kind": "verification-records", "items": sorted(existing.values(), key=lambda x: x["id"])})

    # Report.
    rejected = load_json(run / "rejected-before-verification.json")
    passed = sum(r["pass"] for r in results.values())
    lines = [f"# Text facts: pilot run {run.name}", "",
             f"Checked {checked_at}. Prompts: `pipeline/prompts/`. {RUNS} independent verifiers; a claim passes only with "
             f"{RUNS} of {RUNS}, each with a word-for-word excerpt.", "",
             f"- Claims verified: **{len(results)}**, passed: **{passed}**, failed: **{len(results) - passed}**",
             f"- Rejected by code before verification: **{len(rejected)}**", "",
             "## Failed verification", "", "| Claim | Text | Agreeing | Why |", "|---|---|---|---|"]
    for cid, r in results.items():
        if not r["pass"]:
            lines.append(f"| `{cid}` | {r['claim']['text']} | {r['agreeing']}/{RUNS} | {'; '.join(r['reasons']).replace('|', '/')} |")
    lines += ["", "## Rejected before verification", "", "| Claim | Why |", "|---|---|"]
    lines += [f"| `{x['id']}` | {x['reason']} |" for x in rejected] or ["| none | |"]
    lines += ["", "## Passed", ""]
    lines += [f"- `{cid}` ({r['passage']['contributor']}): {r['claim']['text']}" for cid, r in results.items() if r["pass"]]
    (run / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"{passed} of {len(results)} claims passed; report: {(run / 'report.md').relative_to(ROOT).as_posix()}")


# ---- re-check published statements whose passage changed ------------------------


def text_items(text: dict) -> list[tuple[str, str, dict]]:
    """(claim id, record id, fact) for each published statement, in order.
    Claim ids follow the drafting runs', because the verifier prompt's year
    rule goes by them."""
    sym = text["element"].split(":")[1]
    d = text.get("discovery") or {}
    facts = [(f"{sym}.story.{i}", f) for i, f in enumerate(d.get("story", []))]
    facts += [(f"{sym}.discoveryYear", d["year"])] if d.get("year") else []
    facts += [(f"{sym}.uses.{i}", f) for i, f in enumerate(text.get("uses", []))]
    return [(cid, f["verification"]["recordId"], f) for cid, f in facts]


def changed_claims(run: Path) -> None:
    """Claims for the published statements whose recorded excerpt is no longer
    in the passage they cite, because the source reworded it."""
    src = sources()
    names = {p["element"]: p["elementName"] for p in src.values() if "element" in p}
    claims, gone, total = [], [], 0
    for path in sorted(TEXT_DIR.glob("*.json")):
        text = load_json(path)
        sym, records = text["element"].split(":")[1], {r["id"]: r for r in text["records"]}
        for cid, rid, fact in text_items(text):
            total += 1
            heading = fact["source"]["url"].split("#section=")[1]
            pid = f"{sym}/{heading}/{fact['source']['via']}"
            if pid not in src:
                gone.append((cid, f"PubChem no longer has the passage {pid}"))
            elif not verbatim(records[rid]["evidence"], src[pid]):
                said = fact["value"]
                if cid.endswith(".discoveryYear"):
                    said = (f"{names[sym]} has been known since ancient times." if said == "Ancient"
                            else f"{names[sym]} was discovered or first isolated in {said}.")
                claims.append({"id": cid, "text": said, "passage": pid})
    run.mkdir(parents=True, exist_ok=True)
    write_json(run / "claims.json", claims)
    write_json(run / "rejected-before-verification.json", [{"id": c, "reason": r} for c, r in gone])
    print(f"{len(claims)} of {total} statements to re-check; {len(gone)} whose passage is gone")


def rebuild(text: dict, kept: dict[str, list]) -> list[tuple[str, str, str]]:
    """Put the kept (fact, record) pairs back into an element's text,
    renumbered so ids stay in step with positions. Returns a year that had to
    go because the schema needs a story to hold it."""
    sym, lost = text["element"].split(":")[1], []
    if not kept["story"]:
        lost = [(f"{sym}.discoveryYear", f["value"], "no history statement left to hold it") for f, _ in kept["year"]]
        kept["year"] = []
    text["records"] = []
    for kind, field in (("year", "/discovery/year"), ("story", "/discovery/story"), ("uses", "/uses")):
        for i, (fact, record) in enumerate(kept[kind]):
            pointer = field if kind == "year" else f"{field}/{i}"
            record["id"] = fact["verification"]["recordId"] = f"{sym}{pointer.replace('/', '.')}"
            record["subject"]["field"] = pointer
            text["records"].append(record)
    story, year = [f for f, _ in kept["story"]], [f for f, _ in kept["year"]]
    text["discovery"] = {"story": story, **({"year": year[0]} if year else {})} if story else None
    text["uses"] = [f for f, _ in kept["uses"]]
    return lost


def drop_reviewed(run: Path) -> None:
    """Remove the statements a review of the run turned down, listed with
    reasons in RUN_DIR/dropped-on-review.json, and add them to its report.
    A review can only remove statements, never add or reword one."""
    drops = {(d["element"], d["text"]): d["reason"] for d in load_json(run / "dropped-on-review.json")}
    found = set()
    for path in sorted(TEXT_DIR.glob("*.json")):
        text = load_json(path)
        sym, records = text["element"].split(":")[1], {r["id"]: r for r in text["records"]}
        kept, before = {"story": [], "year": [], "uses": []}, len(found)
        for cid, rid, fact in text_items(text):
            if (sym, fact["value"]) in drops:
                found.add((sym, fact["value"]))
            else:
                kept["year" if cid.endswith(".discoveryYear") else cid.split(".")[1]].append((fact, records[rid]))
        if len(found) > before:
            rebuild(text, kept)
            write_json(path, text)
    if missing := set(drops) - found:
        sys.exit(f"Not found, so not removed: {sorted(missing)}")
    lines = ["", "## Passed, then dropped on review", "", "| Element | Text | Why |", "|---|---|---|"]
    lines += [f"| {e} | {t} | {why} |" for (e, t), why in drops.items()]
    with (run / "report.md").open("a", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    print(f"{len(found)} dropped on review")


def apply_changed(run: Path) -> None:
    """Give each re-checked statement its new excerpt, or remove it. Changes
    nothing if a verifier left a claim unanswered: that isn't a judgment."""
    src = sources()
    claims = {c["id"]: c for c in load_json(run / "claims.json")}
    verdicts = [load_json(run / f"verdicts-{i}.json")["claims"] for i in range(1, RUNS + 1)]
    unanswered = sorted({c for c in claims for v in verdicts if c not in v})
    if unanswered:
        sys.exit(f"Nothing changed: no verdict for {', '.join(unanswered)}")
    gone = {x["id"]: x["reason"] for x in load_json(run / "rejected-before-verification.json")}
    texts = [(p, load_json(p)) for p in sorted(TEXT_DIR.glob("*.json"))]
    years = {cid: f["value"] for _, t in texts for cid, _, f in text_items(t) if cid.endswith(".discoveryYear")}
    results = judge(claims, src, verdicts, years)
    checked_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    verifier = load_json(run / "run.json")["verifier"]
    trail = run.relative_to(ROOT).as_posix() if run.is_relative_to(ROOT) else run.name
    removed = []
    for path, text in texts:
        records = {r["id"]: r for r in text["records"]}
        kept = {"story": [], "year": [], "uses": []}
        for cid, rid, fact in text_items(text):
            r, record = results.get(cid), records[rid]
            if cid in gone or (r and not r["pass"]):
                removed.append((cid, fact["value"], gone.get(cid) or f"{r['agreeing']}/{RUNS}: {'; '.join(r['reasons'])}"))
                continue
            if r:
                fact["source"]["retrieved"] = r["passage"]["retrieved"]
                record.update(retrievedValue=r["excerpt"], evidence=r["excerpt"], checkedAt=checked_at, verifier=verifier,
                              consistency={"runs": RUNS, "agreeing": r["agreeing"]},
                              notes=f"re-checked after PubChem reworded the passage; prompts: pipeline/prompts/; audit trail: {trail}")
            kind = "year" if cid.endswith(".discoveryYear") else cid.split(".")[1]
            kept[kind].append((fact, record))
        removed += rebuild(text, kept)
        write_json(path, text)
    passed = sum(r["pass"] for r in results.values())
    lines = [f"# Re-check of reworded passages: {run.name}", "",
             f"Checked {checked_at}. {RUNS} independent verifiers; a statement stays only with {RUNS} of {RUNS}, each with a "
             "word-for-word excerpt from the passage as it reads now.", "",
             f"- Re-checked: **{len(results)}**, still supported: **{passed}**", f"- Removed: **{len(removed)}**", "",
             "## Removed", "", "| Statement | Text | Why |", "|---|---|---|"]
    lines += [f"| `{c}` | {t} | {str(w).replace('|', '/')} |" for c, t, w in removed] or ["| none | | |"]
    lines += ["", "## Still supported", ""]
    lines += [f"- `{c}`: {r['claim']['text']}" for c, r in results.items() if r["pass"]]
    (run / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"{passed} of {len(results)} still supported; {len(removed)} removed")


# ---- refill the gaps a re-check left ---------------------------------------------


def gaps(recheck: Path) -> dict[str, dict]:
    """What a re-check removed and is still missing, by element: how many
    story and uses statements, and whether the discovery year went."""
    published = {}
    for path in TEXT_DIR.glob("*.json"):
        text = load_json(path)
        for cid, _, fact in text_items(text):
            sym = cid.split(".")[0]
            published.setdefault(sym, set()).add("year" if cid.endswith(".discoveryYear") else fact["value"])
    out: dict[str, dict] = {}
    for c in load_json(recheck / "claims.json"):
        sym, kind = c["id"].split(".")[:2]
        if ("year" if kind == "discoveryYear" else c["text"]) in published.get(sym, set()):
            continue
        room = out.setdefault(sym, {"story": 0, "uses": 0, "year": False})
        if kind == "discoveryYear":
            room["year"] = True
        else:
            room[kind] += 1
    return out


def published_statements(sym: str) -> list[str]:
    path = next(TEXT_DIR.glob(f"*-{sym}.json"))
    return [f"Discovered: {f['value']}" if cid.endswith(".discoveryYear") else f["value"] for cid, _, f in text_items(load_json(path))]


def refill_claims(run: Path, recheck: Path) -> None:
    """Hold the drafts to the room each element has, then the usual checks."""
    drafts, room = load_json(run / "drafts.json"), gaps(recheck)
    for sym, d in drafts["elements"].items():
        have = {t.casefold() for t in published_statements(sym)}
        for kind in ("story", "uses"):
            d[kind] = [x for x in d[kind] if x["text"].strip().casefold() not in have][:room[sym][kind]]
        if not room[sym]["year"]:
            d["discoveryYear"] = None
    write_json(run / "drafts.json", drafts)
    build_claims(run)


def apply_refill(run: Path) -> None:
    """Add the statements that pass after the published ones. Existing
    statements and their records aren't touched."""
    claims = {c["id"]: c for c in load_json(run / "claims.json")}
    drafts = load_json(run / "drafts.json")["elements"]
    verdicts = [load_json(run / f"verdicts-{i}.json")["claims"] for i in range(1, RUNS + 1)]
    years = {f"{sym}.discoveryYear": d["discoveryYear"]["value"] for sym, d in drafts.items() if d.get("discoveryYear")}
    results = judge(claims, sources(), verdicts, years)
    checked_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    verifier = load_json(run / "run.json")["verifier"]
    added, failed = [], []
    # Story before year, because the schema needs a story to hold a year.
    order = {"story": 0, "discoveryYear": 1, "uses": 2}
    for cid, r in sorted(results.items(), key=lambda x: order[x[0].split(".")[1]]):
        sym, kind = cid.split(".")[:2]
        text = r["claim"]["text"]
        if not r["pass"]:
            failed.append((cid, text, f"{r['agreeing']}/{RUNS}: {'; '.join(r['reasons'])}"))
            continue
        path = next(TEXT_DIR.glob(f"*-{sym}.json"))
        data = load_json(path)
        value = years[cid] if kind == "discoveryYear" else text
        if kind == "discoveryYear":
            if not data.get("discovery"):
                failed.append((cid, text, "no history statement to hold it"))
                continue
            field = "/discovery/year"
        else:
            if kind == "story" and not data.get("discovery"):
                data["discovery"] = {"story": []}
            items = data["discovery"]["story"] if kind == "story" else data["uses"]
            field = f"/{'discovery/story' if kind == 'story' else 'uses'}/{len(items)}"
        rid = f"{sym}{field.replace('/', '.')}"
        fact = agent_fact(value, rid, r)
        if kind == "discoveryYear":
            data["discovery"]["year"] = fact
        else:
            items.append(fact)
        data["records"].append(agent_record(rid, f"element:{sym}", field, value, r, checked_at, verifier, run))
        write_json(path, data)
        added.append((cid, r["passage"]["contributor"], text, r["excerpt"]))
    rejected = load_json(run / "rejected-before-verification.json")
    lines = [f"# Replacement statements: {run.name}", "",
             f"Checked {checked_at}. {RUNS} independent verifiers; a statement is added only with {RUNS} of {RUNS}, each with a "
             "word-for-word excerpt.", "",
             f"- Added: **{len(added)}**", f"- Failed verification: **{len(failed)}**",
             f"- Rejected by code before verification: **{len(rejected)}**", "",
             "## Added", "", "| Claim | Text | Source says |", "|---|---|---|"]
    lines += [f"| `{c}` ({by}) | {t} | {e.replace('|', '/')} |" for c, by, t, e in added] or ["| none | | |"]
    lines += ["", "## Not added", "", "| Claim | Text | Why |", "|---|---|---|"]
    lines += [f"| `{c}` | {t} | {w.replace('|', '/')} |" for c, t, w in failed]
    lines += [f"| `{x['id']}` | (rejected before verification) | {x['reason']} |" for x in rejected]
    (run / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(added)} added, {len(failed)} failed, {len(rejected)} rejected by code")


# ---- apply and compare --------------------------------------------------------


def apply(_run: Path | None = None) -> None:
    """Put the current data/text facts into the published element files and
    their records, leaving every extracted number (and its retrieval date)
    untouched. A full `python -m pipeline.elements` rebuild does the same
    merge."""
    data_dir = ROOT / "data" / "verified" / "elements"
    rec_dir = ROOT / "verification" / "records" / "elements"
    changed = 0
    for text_file in sorted(TEXT_DIR.glob("*.json")):
        text = load_json(text_file)
        data_path, rec_path = data_dir / text_file.name, rec_dir / text_file.name
        data, recs = load_json(data_path), load_json(rec_path)
        element = data["items"][0]
        # Same field order as pipeline.elements' merge: uses, then discovery, last.
        element.pop("discovery", None)
        element.pop("uses", None)
        element["uses"] = text.get("uses", [])
        if text.get("discovery"):
            element["discovery"] = text["discovery"]
        recs["items"] = [r for r in recs["items"] if r["method"] != "agent"] + text.get("records", [])
        write_json(data_path, data)
        write_json(rec_path, recs)
        changed += 1
    print(f"applied text facts to {changed} element files")


def compare(run_a: Path, run_b: Path) -> None:
    """Claim-by-claim pass/fail of two runs over the same claims, written to
    RUN_B/comparison.md."""

    def outcome(run: Path) -> dict[str, tuple[bool, int, str]]:
        """Verifier agreement only (supported, with a verbatim excerpt);
        code checks such as year_stated aren't part of the comparison."""
        verdicts = [load_json(run / f"verdicts-{i}.json")["claims"] for i in range(1, RUNS + 1)]
        src = sources()
        out = {}
        for c in load_json(run / "claims.json"):
            ok = sum(1 for v in verdicts if (got := v.get(c["id"])) and got.get("verdict") == "supported"
                     and verbatim(got.get("excerpt"), src[c["passage"]]))
            out[c["id"]] = (ok == RUNS, ok, c["text"])
        return out

    a, b = outcome(run_a), outcome(run_b)
    in_both = sorted(set(a) & set(b))
    reworded = [c for c in in_both if a[c][2] != b[c][2]]
    common = [c for c in in_both if a[c][2] == b[c][2]]
    same = [c for c in common if a[c][0] == b[c][0]]
    differ = [c for c in common if a[c][0] != b[c][0]]
    lines = [f"# Comparison: {run_a.name} vs {run_b.name}", "",
             "Verifier agreement only. Code checks applied at evaluation (such as the discovery-year check) "
             "aren't part of this comparison.", "",
             f"- Same claim, same wording, in both runs: **{len(common)}**",
             f"- Same outcome: **{len(same)}** ({100 * len(same) / max(1, len(common)):.0f}%)",
             f"- Different outcome: **{len(differ)}**", "",
             "| Claim | " + run_a.name + " | " + run_b.name + " |", "|---|---|---|"]
    for c in differ:
        lines.append(f"| `{c}` | {'pass' if a[c][0] else 'fail'} ({a[c][1]}/{RUNS}) | {'pass' if b[c][0] else 'fail'} ({b[c][1]}/{RUNS}) |")
    if reworded:
        lines += ["", "Reworded between the runs, so not compared: " + ", ".join(f"`{c}`" for c in reworded)]
    only = sorted(set(a) ^ set(b))
    if only:
        lines += ["", "Claims in only one run (not compared): " + ", ".join(f"`{c}`" for c in only)]
    (run_b / "comparison.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(same)} of {len(common)} claims have the same outcome; {len(differ)} differ -> {(run_b / 'comparison.md').relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "apply":
        apply()
    elif cmd == "compare":
        compare(Path(sys.argv[2]).resolve(), Path(sys.argv[3]).resolve())
    else:
        run_dir = Path(sys.argv[2]).resolve()
        if cmd == "claims":
            build_claims(run_dir, with_concepts="--with-concepts" in sys.argv[3:])
        elif cmd == "concept-claims":
            concept_claims(run_dir)
        elif cmd == "changed-claims":
            changed_claims(run_dir)
        elif cmd == "apply-changed":
            apply_changed(run_dir)
        elif cmd == "refill-claims":
            refill_claims(run_dir, Path(sys.argv[3]).resolve())
        elif cmd == "apply-refill":
            apply_refill(run_dir)
        elif cmd == "drop-reviewed":
            drop_reviewed(run_dir)
        else:
            evaluate(run_dir)
