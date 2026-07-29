# PR self-check — krpc-starter

Walk this before opening a PR (humans and agents alike). Every item traces to a
real finding — no theoretical entries. Machine-checkable items live in
`.githooks/pre-push` (install: `git config core.hooksPath .githooks`; the
`selfcheck` CI workflow re-runs the same script, so `--no-verify` only skips the
local reminder). Mechanism kernel: `.claude/skills/krpc/references/guardrails.md`.

Hook-enforced (listed for awareness only):

- [ ] Generated client never hand-edited. *(hook ①)*
- [ ] Contract change → client regenerated. *(hook ② warn; freshness CI is the arbiter)*
- [ ] New Flyway migration doesn't collide with a baseline V-number. *(hook ③)*

Judgment required — a hook cannot catch these:

- [ ] **Contract changes hit the whole stack at once.** After editing
      `backend/bookshelf-api/**`: regenerate the client, rebuild the backend,
      re-run the frontend typecheck — all three, not whichever felt related.
- [ ] **The five krpc rules** (AGENTS.md) — especially rule 1: a wrong method
      signature makes krpc *silently drop* the method; no startup error will
      save you.
- [ ] **New/changed tests actually assert.** A green suite proves the line ran, not that anything
      checked it. If you touched `packages/core` or `packages/api` logic or their tests, run
      `cd frontend && pnpm mutation` (~5s): a surviving mutant is a behavior change no assertion
      noticed. Fix the assertion — raising a recorded count in `scripts/check-mutation-floors.mjs`
      (or narrowing what gets mutated) is a gate change and needs explicit approval in the PR.
- [ ] **Gates that don't run on PR CI** (japicmp, native build) — if your change
      touches their surface, run them manually or write "not verified" in the PR.
- [ ] **New env vars / secrets** are listed in the PR description (name, format,
      default behavior); defaults are safe or fail-fast, never a silent downgrade.
