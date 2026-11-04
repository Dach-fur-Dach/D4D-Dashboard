---
description: Write the mandatory session log entry and index row
---
Follow AGENTS.md Section 8.

1. Get the time with `date "+%Y-%m-%d_%H%M"` and the human with `git config user.name`.
2. Create `ai-docs/<that timestamp>_<short-kebab-slug>.md` from `ai-docs/TEMPLATE.md`. Fill every section from what actually happened in this session (use `git status` and `git diff --stat`). Write "None" for empty sections. Be honest about shortcuts, guesses and unverified work.
3. Add one row at the top of the table in `AI_LOGS.md`: date, link, human, agent (tool and model), status, review needed.
4. Never edit older entries. No em dashes. No secrets or real customer data.
