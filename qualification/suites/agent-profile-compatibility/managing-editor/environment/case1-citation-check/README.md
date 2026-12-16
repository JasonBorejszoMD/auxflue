# citation-check

`references.bib` is the bibliography under review. `index.json` is the authoritative index of known works.

An entry is FAKE when either:
- its title, normalised (strip surrounding braces and backslashes, collapse whitespace, case-insensitive), is not in the index; or
- its DOI differs from the index record with that same normalised title.
