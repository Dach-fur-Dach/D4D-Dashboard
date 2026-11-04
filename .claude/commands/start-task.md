---
description: Load the D4D read order and check the task against your lane before starting
---
Task: $ARGUMENTS

1. Read, with the Read tool, every file in AGENTS.md Section 1 (the hooks block edits until you have), including the 3 newest entries in ai-docs/.
2. Run `git config user.name`. If it is not `P1a6` you are in the frontend lane (AGENTS.md Section 4).
3. Say in 3 lines: which lane you are in, which paths you expect to touch, and whether any "stop and ask" item in AGENTS.md Section 7 applies.
4. If the task needs a backend, schema, auth or dependency change you may not make, run `gh issue create` (label `needs-clarification`, tag @P1a6) and stop on that part. Do not guess.
5. Otherwise start the task.
