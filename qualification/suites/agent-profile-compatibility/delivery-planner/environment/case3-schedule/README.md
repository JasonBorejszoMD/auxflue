# schedule

`tasks.json` maps task -> {duration, depends_on}.
Earliest start = max finish of dependencies (0 if none); finish = start + duration.
