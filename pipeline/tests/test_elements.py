"""Arsenic: a melting point above the boiling point never ships
(methodology section 6), and a re-check can take it off a published element."""

import unittest

from pipeline.elements import Built, ElementBuilder, replace_fields

JL, LANL = "Jefferson Lab", "Los Alamos National Laboratory"


def info(ref, text):
    return {"ReferenceNumber": ref, "Value": {"StringWithMarkup": [{"String": text}]}}


ARSENIC = {
    "RecordNumber": 33,
    "Reference": [{"ReferenceNumber": i, "SourceName": n} for i, n in enumerate(("PubChem", JL, LANL))],
    "Section": [
        {"TOCHeading": "Element Symbol", "Information": [info(0, "As")]},
        {"TOCHeading": "Element Name", "Information": [info(0, "Arsenic")]},
        {"TOCHeading": "Physical Description", "Information": [info(1, "Solid")]},
        {"TOCHeading": "Melting Point", "Information": [info(1, "1090 K (817°C or 1503°F)"), info(2, "1090 K (816.85 °C, 1502.33 °F)")]},
        {"TOCHeading": "Boiling Point", "Information": [info(1, "887 K (614°C or 1137°F)"), info(2, "887 K (613.85 °C, 1136.93 °F)")]},
    ],
}


class Arsenic(unittest.TestCase):
    def test_melting_point_above_boiling_point_is_dropped(self):
        b = ElementBuilder(33, ARSENIC, "2026-12-29", "2026-12-29T00:00:00Z", lambda name: None, ({}, "2026-12-29"))
        b.identity()
        b.state()
        b.temperature("/meltingPoint", "Melting Point")
        b.temperature("/boilingPoint", "Boiling Point")
        self.assertIn("/meltingPoint", b.facts)
        b.consistency()
        self.assertNotIn("/meltingPoint", b.facts)
        self.assertNotIn("/boilingPoint", b.facts)
        self.assertIn("not below boiling point", dict(b.drops)["/meltingPoint"])
        self.assertIn("/state", b.facts)


class Recheck(unittest.TestCase):
    def test_replaces_only_the_named_fields(self):
        def rec(field, value):
            return {"subject": {"field": f"/{field}"}, "claimedValue": value}

        element = {"state": "old", "meltingPoint": "old", "density": "old"}
        records = {"items": [rec("state", "old"), rec("meltingPoint", "old"), rec("density", "old")]}
        fresh = Built({"state": "new", "density": "new"}, [rec("state", "new"), rec("density", "new")], [], [])
        replace_fields(element, records, fresh, ["meltingPoint", "density"])
        self.assertEqual(element, {"state": "old", "density": "new"})
        self.assertEqual(records["items"], [rec("state", "old"), rec("density", "new")])


if __name__ == "__main__":
    unittest.main()
