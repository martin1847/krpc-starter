// @ts-check
/**
 * Assertion-strength gate (mutation testing) — `pnpm mutation`.
 *
 * WHY a green suite is not evidence: coverage proves a line RAN, not that any assertion would
 * notice if it changed. Stryker rewrites the source one small change at a time (`>` -> `>=`,
 * `+` -> `-`, drop a statement) and re-runs the suite; a mutant that survives is a line your
 * tests execute but do not check. That is the honest signal for "perpetually green" tests, and
 * it is the failure mode that dominates machine-written tests specifically (a 86k-patch sample
 * found 80.2% of agent test patches weak- or no-oracle — arXiv:2606.18168).
 *
 * SCOPE is deliberately narrow, because a slow gate is a failed gate: only the pure, boot-free
 * logic — `packages/core` (money/format) and the `packages/api` envelope + URL resolution. The
 * backend's only service test is a `@QuarkusTest` (container boot + Postgres per run), so PIT-style
 * per-mutant reruns there are not viable; that side stays on ArchUnit + integration tests.
 *
 * The globs are directory-wide on purpose: a NEW file in `packages/core` or `packages/api` enters
 * the gate by default and fails `check-mutation-floors.mjs` as unregistered, instead of quietly
 * sitting outside it. Only two files are named exclusions:
 *   - `packages/api/src/rpc.ts`, `trace.ts` — untested today; excluded from mutation. There is no
 *     coverage gate standing behind them either. Candidates for inclusion the day they get tests.
 * Out of scope entirely:
 *   - `packages/api-client/**` — generated, never hand-edited (see AGENTS.md).
 *   - `packages/app`, `apps/**` — UI; no pure unit tests to run against mutants.
 *
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */
export default {
  packageManager: 'pnpm',
  testRunner: 'vitest',
  // Explicit: under pnpm's strict node_modules layout Stryker's default `@stryker-mutator/*`
  // plugin glob finds nothing ("no TestRunner plugins were loaded").
  plugins: ['@stryker-mutator/vitest-runner'],
  vitest: { configFile: 'vitest.mutation.config.ts' },
  reporters: ['clear-text', 'html', 'json', 'progress'],
  htmlReporter: { fileName: '.stryker-tmp/reports/mutation.html' },
  jsonReporter: { fileName: '.stryker-tmp/reports/mutation.json' },
  tempDirName: '.stryker-tmp',
  timeoutMS: 10_000,

  mutate: [
    'packages/core/src/**/*.ts',
    'packages/api/src/**/*.ts',
    '!**/*.test.ts',
    '!packages/api/src/rpc.ts',
    '!packages/api/src/trace.ts',
  ],

  // Run only the tests that covered the mutated line (Stryker gets the map from vitest's
  // coverage instrumentation). Keeps the whole run in the seconds range.
  coverageAnalysis: 'perTest',

  // Local dev loop: reuse last run's results for untouched files. The state file is gitignored
  // and CI runs the full sweep, so the gate can never go green on stale state.
  incremental: true,
  incrementalFile: '.stryker-tmp/incremental.json',

  // MEASURED baseline (2026-07-29, clean tree): 130 mutants, 97 killed, 21 survived,
  // 12 no-coverage -> 74.62% project score. `break` sits a few points under that as a coarse
  // safety net only; the sharp gate is the per-file, zero-slack ratchet on undetected-mutant
  // COUNT in scripts/check-mutation-floors.mjs (a project-wide percentage is too blunt — one
  // deleted assertion moves it by ~1.5 points). Never lower either to make a red build green.
  thresholds: { high: 90, low: 75, break: 70 },
};
