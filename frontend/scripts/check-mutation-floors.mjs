#!/usr/bin/env node
/**
 * check-mutation-floors.mjs — per-file assertion-strength floors.
 *
 * Stryker's own `thresholds.break` is a whole-project number, and that is too blunt to bite:
 * measured here, deleting one real assertion in `money.test.ts` moves the project score by
 * 1.5 points (2 mutants out of 130) — a project-level floor set "a few points below baseline"
 * would stay green through it. The same deletion moves `money.ts` from 100% to 92%.
 *
 * So the gate is per file: every mutated file carries the score it MEASURED, and may not fall
 * more than SLACK points below it. That is what makes a weakened oracle go red where it happened
 * instead of being averaged away by the rest of the repo.
 *
 * Ratchet discipline:
 *   - Floors only go UP. If a file's real score rises, raise its floor in the same PR.
 *   - Lowering a floor is a REQUIRE-APPROVAL change: it means "we accept weaker tests here".
 *   - A new mutated file must be added here (an unlisted file fails the run — no silent bypass).
 *
 * Usage: node scripts/check-mutation-floors.mjs   (run by `pnpm mutation`, after `stryker run`)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, relative } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const REPORT = resolve(ROOT, '.stryker-tmp/reports/mutation.json');

/** Points a file may drop below its recorded score before the gate goes red. */
const SLACK = 4;

/**
 * MEASURED mutation score per file (2026-07-29, `pnpm mutation` on a clean tree) — not targets.
 * Low numbers are honest reporting, not an aspiration: they say "these lines run in a test but
 * nothing checks them". Raise the number when the tests actually improve.
 */
const MEASURED = {
  'packages/core/src/money.ts': 100.0,
  'packages/core/src/format.ts': 82.14,
  'packages/api/src/types.ts': 83.33,
  'packages/api/src/transport.ts': 84.62,
  'packages/api/src/bookshelf.ts': 60.87,
  'packages/api/src/query.ts': 41.67,
};

/** Mutant statuses that count as "detected" / "undetected" per the mutation-testing schema. */
const DETECTED = new Set(['Killed', 'Timeout']);
const UNDETECTED = new Set(['Survived', 'NoCoverage']);

let report;
try {
  report = JSON.parse(readFileSync(REPORT, 'utf8'));
} catch {
  console.error(`✖ mutation report not found at ${relative(ROOT, REPORT)} — run \`pnpm mutation\`.`);
  process.exit(1);
}

const failures = [];
const rows = [];

for (const [file, entry] of Object.entries(report.files ?? {})) {
  const key = file.split('\\').join('/');
  const detected = entry.mutants.filter((m) => DETECTED.has(m.status)).length;
  const undetected = entry.mutants.filter((m) => UNDETECTED.has(m.status)).length;
  const total = detected + undetected;
  if (total === 0) continue;

  const score = (detected / total) * 100;
  const measured = MEASURED[key];
  if (measured === undefined) {
    failures.push(`${key}: mutated but has no recorded floor — add it to MEASURED (score ${score.toFixed(2)}%)`);
    continue;
  }
  const floor = measured - SLACK;
  const ok = score >= floor;
  rows.push(`${ok ? '✓' : '✖'} ${key.padEnd(34)} ${score.toFixed(2).padStart(6)}%  (floor ${floor.toFixed(2)}%)`);
  if (!ok) {
    const survived = entry.mutants.filter((m) => UNDETECTED.has(m.status)).length;
    failures.push(
      `${key}: ${score.toFixed(2)}% < ${floor.toFixed(2)}% — ${survived} mutant(s) undetected. ` +
        `Some line here changed behavior and no assertion noticed.`,
    );
  }
}

for (const key of Object.keys(MEASURED)) {
  if (!Object.keys(report.files ?? {}).some((f) => f.split('\\').join('/') === key)) {
    failures.push(`${key}: recorded in MEASURED but not mutated — was it removed from stryker.config.mjs \`mutate\`?`);
  }
}

console.log(rows.sort().join('\n'));

if (failures.length > 0) {
  console.error('\n✖ assertion-strength floors breached:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  console.error(
    '\n  Fix the tests (assert the behavior the mutant changed), not the floor. Open the report:\n' +
      '  frontend/.stryker-tmp/reports/mutation.html\n',
  );
  process.exit(1);
}

console.log('\n✓ every mutated file holds its measured assertion-strength floor.');
