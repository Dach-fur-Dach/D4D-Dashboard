# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root.
- **`docs/DECISIONS.md`**: this repo's ADR log. Read the entries that touch the area you're about to work in. It is also part of the mandatory read order in `AGENTS.md` Section 1.

If `GLOSSARY.md` doesn't exist, **proceed silently**. Don't flag its absence; don't suggest creating it upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates it lazily when terms actually get resolved.

## File structure

Single-context repo:

```
/
├── GLOSSARY.md
├── docs/DECISIONS.md     ← all decisions, newest on top
├── apps/
└── packages/
```

There is no `docs/adr/` directory. When a skill says "record an ADR", add an entry to the top of `docs/DECISIONS.md` using the template at the top of that file (or `/decision`). Entries are append-only: never edit or delete a past entry. If a decision changes, add a new entry that supersedes it and links back.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids. German domain terms (Mieterstrom, Zähler, Summenzähler, Netzbetreiber, Wohneinheiten, Abschlag, Grundgebühr, Vertragsstatus) are used as-is, see `AGENTS.md` Section 6.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag decision conflicts

If your output contradicts an entry in `docs/DECISIONS.md`, surface it explicitly rather than silently overriding:

> _Contradicts the 2026-11-09 entry "Auth is Supabase login, the API verifies the Supabase JWT", but worth reopening because…_

Per `AGENTS.md` Section 7, a contradiction means stop and ask the human.
