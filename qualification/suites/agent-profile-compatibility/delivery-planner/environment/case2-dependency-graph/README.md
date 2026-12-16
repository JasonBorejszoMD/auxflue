# dependency-graph

`modules.json` maps module -> {duration, depends_on}.
Order: Kahn's algorithm; when several modules are ready, pick the alphabetically first.
Level: 0 for modules with no dependencies, else 1 + max(level of dependencies).
