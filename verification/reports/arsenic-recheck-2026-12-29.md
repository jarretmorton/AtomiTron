# Arsenic re-check, 2026-12-29

`python -m pipeline.elements --only 33 --recheck meltingPoint boilingPoint`,
from PubChem's arsenic page as retrieved on 2026-12-29.

| Field | Jefferson Lab | Los Alamos National Laboratory | Result |
|---|---|---|---|
| Melting point | 1090 K (817°C or 1503°F) | 1090 K (816.85 °C, 1502.33 °F) | removed |
| Boiling point | 887 K (614°C or 1137°F) | 887 K (613.85 °C, 1136.93 °F) | left out, as before |

**Reason:** failed the consistency check that a melting point must be below
the boiling point ([methodology](../methodology.md), section 6). Neither
contributor says what conditions its figures hold for, so neither can be shown
with a label.

The melting point shipped before because the two contributors' boiling points
disagreed in November (614 and 603 °C). With no accepted boiling point, there
was nothing to compare it with.
