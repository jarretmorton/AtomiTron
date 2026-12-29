# Drafting prompt, addition: refilling removed statements

This is added to `draft_element_text.md` when some of an element's published
statements were removed because their source passage was reworded. Everything
in that prompt still applies, except how many statements to write.

- **ROOM** in the user message says what to write: at most `story` story
  statements, at most `uses` uses statements, and a discovery year only if
  `year` is true (otherwise use null). Fewer is fine. Write none rather than
  a weak one.
- **PUBLISHED** lists the statements that are staying. Don't repeat or
  rephrase any of them, and don't write anything that disagrees with one. If
  a passage disagrees with a published statement, leave that point out.
- Follow the passage's own wording closely. Statements are often rejected for
  one small addition the passage doesn't make, such as "commonly", "modern"
  or "natural".
