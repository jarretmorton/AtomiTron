"""Re-checking published statements whose source passage was reworded."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

from pipeline import text_facts as T

URL = "https://pubchem.ncbi.nlm.nih.gov/element/1#section=Uses"


def statement(i, text, evidence):
    rid = f"X.uses.{i}"
    return ({"value": text, "source": {"url": URL, "retrieved": "old", "via": "Lab"}, "verification": {"status": "pass", "recordId": rid}},
            {"id": rid, "subject": {"entity": "element:X", "field": f"/uses/{i}"}, "claimedValue": text, "evidence": evidence})


class Recheck(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.run_dir = self.dir / "run"
        pairs = [statement(0, "Same.", "the same words"), statement(1, "Dropped.", "old words"), statement(2, "Kept.", "older words")]
        self.file = self.dir / "text" / "001-X.json"
        T.write_json(self.file, {"element": "element:X", "discovery": None, "uses": [f for f, _ in pairs], "records": [r for _, r in pairs]})
        T.write_json(self.dir / "src" / "sources.json", [{"id": "X/Uses/Lab", "element": "X", "elementName": "Xium", "heading": "Uses", "url": URL,
                                                         "contributor": "Lab", "retrieved": "new", "text": "the same words and new words"}])
        for name, value in (("TEXT_DIR", self.dir / "text"), ("SOURCES_DIR", self.dir / "src")):
            p = mock.patch.object(T, name, value)
            p.start()
            self.addCleanup(p.stop)
        T.changed_claims(self.run_dir)
        T.write_json(self.run_dir / "run.json", {"verifier": "v"})

    def verdicts(self, answers):
        for n in range(1, 4):
            T.write_json(self.run_dir / f"verdicts-{n}.json", {"claims": answers})

    def test_only_reworded_passages_are_rechecked(self):
        self.assertEqual([c["id"] for c in T.load_json(self.run_dir / "claims.json")], ["X.uses.1", "X.uses.2"])

    def test_keeps_removes_and_renumbers(self):
        self.verdicts({"X.uses.1": {"verdict": "not_supported", "reason": "gone"}, "X.uses.2": {"verdict": "supported", "excerpt": "new words"}})
        T.apply_changed(self.run_dir)
        text = T.load_json(self.file)
        self.assertEqual([f["value"] for f in text["uses"]], ["Same.", "Kept."])
        self.assertEqual([r["id"] for r in text["records"]], ["X.uses.0", "X.uses.1"])
        self.assertEqual([r["evidence"] for r in text["records"]], ["the same words", "new words"])
        self.assertEqual([f["source"]["retrieved"] for f in text["uses"]], ["old", "new"])

    def test_an_unanswered_claim_changes_nothing(self):
        before = self.file.read_text("utf-8")
        self.verdicts({"X.uses.1": {"verdict": "supported", "excerpt": "new words"}})
        with self.assertRaises(SystemExit):
            T.apply_changed(self.run_dir)
        self.assertEqual(self.file.read_text("utf-8"), before)

    def test_refill_adds_only_what_was_removed(self):
        self.verdicts({"X.uses.1": {"verdict": "not_supported", "reason": "gone"}, "X.uses.2": {"verdict": "supported", "excerpt": "new words"}})
        T.apply_changed(self.run_dir)
        self.assertEqual(T.gaps(self.run_dir), {"X": {"story": 0, "uses": 1, "year": False}})
        refill = self.dir / "refill"
        draft = lambda t: {"text": t, "passage": "X/Uses/Lab", "excerpt": "and new"}
        T.write_json(refill / "drafts.json", {"elements": {"X": {"discoveryYear": {"value": 1800}, "story": [draft("No room.")],
                                                                 "uses": [draft("kept."), draft("Fresh."), draft("Too many.")]}}})
        T.refill_claims(refill, self.run_dir)
        self.assertEqual([c["text"] for c in T.load_json(refill / "claims.json")], ["Fresh."])
        T.write_json(refill / "run.json", {"verifier": "v"})
        for n in range(1, 4):
            T.write_json(refill / f"verdicts-{n}.json", {"claims": {"X.uses.0": {"verdict": "supported", "excerpt": "and new"}}})
        T.apply_refill(refill)
        text = T.load_json(self.file)
        self.assertEqual([f["value"] for f in text["uses"]], ["Same.", "Kept.", "Fresh."])
        self.assertEqual([r["id"] for r in text["records"]], ["X.uses.0", "X.uses.1", "X.uses.2"])
        self.assertEqual(text["records"][2]["subject"]["field"], "/uses/2")

    def test_review_removes_and_renumbers(self):
        T.write_json(self.run_dir / "dropped-on-review.json", [{"element": "X", "text": "Dropped.", "reason": "why"}])
        (self.run_dir / "report.md").write_text("# Report\n")
        T.drop_reviewed(self.run_dir)
        text = T.load_json(self.file)
        self.assertEqual([(f["value"], f["verification"]["recordId"]) for f in text["uses"]], [("Same.", "X.uses.0"), ("Kept.", "X.uses.1")])
        self.assertIn("| X | Dropped. | why |", (self.run_dir / "report.md").read_text())
        with self.assertRaises(SystemExit):  # a listed statement that isn't there
            T.drop_reviewed(self.run_dir)


if __name__ == "__main__":
    unittest.main()
