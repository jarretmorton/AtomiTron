"""Draw the spot-review sample for checkpoint 2 (spec 10.4a), after phase 4.

    python -m pipeline.spot_review_reactions checkpoint-2

Checkpoint 1 (spot_review.py) covered elements. This one is weighted toward
reactions and energies, as the spec asks, with a few element facts from the
2026-12-29 refresh. Like checkpoint 1, the seed is the checkpoint name, the
quotas are fixed before the draw, and nothing is swapped out afterwards.
At most two facts come from one element, compound or reaction.

Left out: names, formulas, energy directions, and the first summary line,
which code writes from the names and the equation. So are values that the app
doesn't show, such as a formation energy that no reaction uses.

Writes verification/spot-reviews/<name>-sample.json. Then run
`python -m pipeline.spot_worksheet <name>`.
"""

from __future__ import annotations

import json
import random
import sys
from urllib.parse import quote

from pipeline.spot_review import DATA, HOW, OUT, RECORDS, ROOT, TRIVIAL_FIELDS, facts_in, label, show

APP = "https://jarretmorton.github.io/AtomiTron/"
VERIFIED = ROOT / "data" / "verified"
REFRESHED = "2026-12-29"
QUOTAS = {"reaction-energy": 5, "formation-energy": 4, "reaction-text": 7, "compound": 4, "element-value": 3, "element-text": 2}

LAYERS = {
    "/summary": "1 What happens", "/bonding": "2 The bond", "/energy/trigger": "3 Energy",
    "/energy/enthalpy": "5 The real chemistry", "/hazard": "the hazard box", "/whyNot": "Why",
}
FIELDS = {
    "/summary": "What you would notice", "/bonding/type": "Kind of bond", "/bonding/why": "Why it bonds that way",
    "/energy/trigger": "What starts it", "/energy/enthalpy": "Reaction energy (ΔH)", "/hazards": "Hazard statement (GHS)", "/hazard": "Why this is dangerous",
    "/whyNot": "Why they don't react", "/appearance": "What it looks like", "/uses": "What it is used for",
    "/standardState": "State at room temperature", "/meltingPoint": "Melting point",
}
PHASES = {"s": "solid", "l": "liquid", "g": "gas"}


def named(table: dict, field: str) -> str:
    return next(v for k, v in table.items() if field.startswith(k))


def capital(text: str) -> str:
    return text[:1].upper() + text[1:]  # not capitalize(), which would lower the III in iron(III)


def shown(field: str, value, unit) -> str:
    """The value as the app shows it: shares as percentages, and a real minus sign."""
    if field.endswith("/abundance") and isinstance(value, float):
        return f"{float(f'{value * 100:.10g}'):g}%"
    text = show(value, unit)
    return text if isinstance(value, str) else text.replace("-", "\u2212")


def load(path):
    return json.loads(path.read_text("utf-8"))["items"]


def main(name: str) -> None:
    records = {r["id"]: r for f in RECORDS.rglob("*.json") for r in load(f)}
    compounds = {c["id"]: c for c in load(VERIFIED / "compounds.json")}
    reactions = load(VERIFIED / "reactions.json")
    owner_of = {}  # record id -> compound, for the inputs of an energy
    for c in compounds.values():
        for h in c["formationEnthalpies"]:
            owner_of[h["value"]["verification"]["recordId"]] = (c, h["phase"])

    def token(i: str) -> str:
        return i.split(":")[1] if i.startswith("element:") else quote(compounds[i]["formula"]["value"], safe="")

    def page(r: dict) -> str:
        return f"{APP}#/combine/{'+'.join(map(token, r['inputs']))}"

    used_in: dict[str, dict] = {}  # formation record -> the first reaction whose working shows it
    made_in: dict[str, dict] = {}  # compound -> the first reaction whose result describes it
    for r in reactions:
        for i in (r.get("energy", {}).get("enthalpy") or {}).get("derivation", {}).get("inputs", []):
            used_in.setdefault(i, r)
        for p in r.get("products") or []:
            made_in.setdefault(p["substance"], r)

    pool = []  # (category, owner id, item without its number)

    def add(category, owner, title, field, where, app_url, fact, record, inputs=()):
        pool.append((category, owner, {
            "recordId": record["id"], "element": title, "symbol": None, "field": field, "where": where, "appUrl": app_url,
            "shown": shown(record["subject"]["field"], fact["value"], fact["unit"]), "qualifier": fact.get("qualifier"), "uncertain": fact["uncertain"],
            "sourceUrl": fact["source"]["url"], "contributor": fact["source"].get("via"), "method": record["method"],
            "category": category, "rule": fact["derivation"]["rule"] if fact.get("derivation") else None,
            "inputs": list(inputs), "evidence": record.get("evidence") if record["method"] == "agent" else None,
            "how": HOW[record["method"]], "notes": record.get("notes"),
        }))

    for r in reactions:
        for path, fact in facts_in(r):
            rec = records[fact["verification"]["recordId"]]
            field = rec["subject"]["field"]
            if field == "/energy/enthalpy":
                d = fact["derivation"]
                inputs = []
                for rid, w in zip(d["inputs"], d["weights"]):
                    c, phase = owner_of[rid]
                    ir = records[rid]
                    inputs.append({"what": f"{c['name']['value']} ({PHASES[phase]})", "weight": w, "value": shown(ir["subject"]["field"], ir["claimedValue"], ir["unit"]),
                                   "sourceUrl": ir["sourceUrl"], "contributor": ir.get("upstream")})
                add("reaction-energy", r["id"], r["title"], named(FIELDS, field), named(LAYERS, field), page(r), fact, rec, inputs)
            elif rec["method"] == "agent":
                add("reaction-text", r["id"], r["title"], named(FIELDS, field), named(LAYERS, field), page(r), fact, rec)

    for c in compounds.values():
        for path, fact in facts_in(c):
            rec = records[fact["verification"]["recordId"]]
            field = rec["subject"]["field"]
            if field.startswith("/formationEnthalpies"):
                r = used_in.get(rec["id"])
                if r and rec["method"] == "extract":
                    add("formation-energy", c["id"], f"{capital(c['name']['value'])} ({PHASES[field[-1]]})", "Formation energy",
                        f"{LAYERS['/energy/enthalpy']}, in the working", page(r), fact, rec)
            elif field not in ("/name", "/formula") and not field.endswith("/reportedBy") and rec["method"] != "derive" and c["id"] in made_in:
                r = made_in[c["id"]]
                add("compound", c["id"], capital(c["name"]["value"]), named(FIELDS, field), "4 The new substance", page(r), fact, rec)

    for f in sorted(DATA.glob("*.json")):
        e = load(f)[0]
        for path, fact in facts_in(e):
            rec = records[fact["verification"]["recordId"]]
            field = rec["subject"]["field"]
            if field in TRIVIAL_FIELDS or rec["method"] == "derive" or not rec["checkedAt"].startswith(REFRESHED):
                continue
            category = "element-text" if rec["method"] == "agent" else "element-value"
            add(category, e["symbol"]["value"], e["name"]["value"], label(field, e), None, f"{APP}#/element/{e['symbol']['value']}", fact, rec)

    rng = random.Random(f"atomitron-{name}")
    items, per_owner = [], {}
    for category, quota in QUOTAS.items():
        candidates = [p for p in pool if p[0] == category]
        rng.shuffle(candidates)
        taken = 0
        for _, owner, item in candidates:
            if taken == quota:
                break
            if per_owner.get(owner, 0) >= 2:
                continue
            per_owner[owner] = per_owner.get(owner, 0) + 1
            items.append(item)
            taken += 1

    items = [{"n": i, **it} for i, it in enumerate(items, 1)]
    out = OUT / f"{name}-sample.json"
    out.write_text(json.dumps({"checkpoint": name, "seed": f"atomitron-{name}", "quotas": QUOTAS, "poolSize": len(pool), "items": items},
                              indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(items)} of {len(pool)} facts sampled -> {out.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main(sys.argv[1])
