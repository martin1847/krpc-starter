#!/usr/bin/env node
/**
 * check-mutation-floors.mjs — per-file assertion-strength ratchet.
 *
 * Stryker's own `thresholds.break` is a whole-project percentage, and that is too blunt to bite:
 * measured here, deleting one real assertion in `money.test.ts` moves the project score by
 * 1.5 points (2 mutants out of 130) — a project-level floor set "a few points below baseline"
 * stays green through exactly the regression this gate exists to catch.
 *
 * So the gate is per file, on the UNDETECTED-MUTANT COUNT, with zero slack. Mutation results here
 * are deterministic (same mutants, same pure tests, no timing), so "one more mutant nobody
 * noticed" is a real regression, not noise — it goes red immediately.
 *
 * Fail-closed by construction:
 *   - Only `Killed` / `Timeout` count as detected. EVERY other status — `Survived`, `NoCoverage`,
 *     `Ignored` (i.e. `// Stryker disable`), `Pending`, `CompileError`, `RuntimeError`, or any
 *     future status string — counts as UNDETECTED and enters the count. Silencing a mutant is
 *     therefore indistinguishable from failing to kill it.
 *   - Each registered file must still produce at least the mutant count it was measured with, so
 *     disabling a whole file (or dropping it from `mutate`) fails instead of reporting 0/0 = fine.
 *   - A mutated file with no entry here fails; a registered file missing from the report fails.
 *   - The report itself is schema-validated before any of this is trusted.
 *
 * Updating MEASURED (the legitimate procedure — do it in the same PR as the change):
 *   1. `pnpm mutation` and read the printed table plus `.stryker-tmp/reports/mutation.html`.
 *   2. Review WHY each count moved: new code with untested branches, or a weakened oracle?
 *      A survivor is a line that changed behavior with nobody watching — fix the test first.
 *   3. Only then edit the numbers below, and say in the PR description which file moved, by how
 *      much, and why. RAISING an undetected count is a REQUIRE-APPROVAL change (AGENTS.md
 *      "Generated & protected paths"): it means "we accept weaker tests here".
 *
 * Usage: node scripts/check-mutation-floors.mjs   (run by `pnpm mutation`, after `stryker run`)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, relative } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const REPORT = resolve(ROOT, '.stryker-tmp/reports/mutation.json');

/**
 * MEASURED per file (2026-07-29, `pnpm mutation` on a clean tree) — observations, not targets.
 *   `mutants`    minimum number of mutants the file must still produce (anti whole-file silencing)
 *   `undetected` exact number of mutants nothing detected — the ratchet; one more is red.
 * Non-zero undetected counts are honest reporting: those lines run in a test but nothing checks
 * them. They may only go DOWN.
 */
const MEASURED = {
  'packages/core/src/money.ts': { mutants: 25, undetected: 0 },
  'packages/core/src/format.ts': { mutants: 28, undetected: 5 },
  'packages/api/src/types.ts': { mutants: 6, undetected: 1 },
  'packages/api/src/transport.ts': { mutants: 13, undetected: 2 },
  'packages/api/src/bookshelf.ts': { mutants: 46, undetected: 18 },
  'packages/api/src/query.ts': { mutants: 12, undetected: 7 },
};

/** The ONLY statuses that count as detected. Everything else is undetected (fail-closed). */
const DETECTED = new Set(['Killed', 'Timeout']);

const die = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

let report;
try {
  report = JSON.parse(readFileSync(REPORT, 'utf8'));
} catch (e) {
  die(`mutation report unreadable at ${relative(ROOT, REPORT)} (${e.message}) — run \`pnpm mutation\`.`);
}

// ── Schema validation: an unparseable or reshaped report must fail, never silently score 0 files.
if (typeof report !== 'object' || report === null) die('mutation report is not an object.');
if (typeof report.schemaVersion !== 'string') die('mutation report has no schemaVersion — unexpected format.');
if (typeof report.files !== 'object' || report.files === null) die('mutation report has no `files` map.');
for (const [file, entry] of Object.entries(report.files)) {
  if (typeof entry !== 'object' || entry === null || !Array.isArray(entry.mutants)) {
    die(`mutation report entry for ${file} has no mutants array — unexpected format.`);
  }
  for (const m of entry.mutants) {
    if (typeof m?.status !== 'string') die(`mutation report entry for ${file} has a mutant without a status.`);
  }
}

const normalize = (p) => p.split('\\').join('/');
const seen = new Map();
const failures = [];
const notes = [];
const rows = [];

for (const [file, entry] of Object.entries(report.files)) {
  const key = normalize(file);
  const total = entry.mutants.length;
  if (total === 0) continue; // e.g. a barrel file: mutated glob matched it, nothing to mutate
  const undetected = entry.mutants.filter((m) => !DETECTED.has(m.status)).length;
  seen.set(key, { total, undetected });

  const measured = MEASURED[key];
  if (measured === undefined) {
    failures.push(
      `${key}: mutated but not registered — add { mutants: ${total}, undetected: ${undetected} } to MEASURED ` +
        `(new files enter the gate by default; that is the point).`,
    );
    continue;
  }

  const countOk = undetected <= measured.undetected;
  const sizeOk = total >= measured.mutants;
  rows.push(
    `${countOk && sizeOk ? '✓' : '✖'} ${key.padEnd(34)} ${String(undetected).padStart(2)} undetected ` +
      `(max ${measured.undetected}) of ${String(total).padStart(3)} mutants (min ${measured.mutants})`,
  );

  if (!countOk) {
    failures.push(
      `${key}: ${undetected} undetected mutant(s) > ${measured.undetected} recorded — ` +
        `${undetected - measured.undetected} line change(s) here altered behavior and no assertion noticed.`,
    );
  }
  if (!sizeOk) {
    failures.push(
      `${key}: only ${total} mutants, was ${measured.mutants} — mutants were removed or silenced ` +
        `(\`// Stryker disable\`, a narrowed \`mutate\` glob, or deleted logic). Fewer mutants is not progress.`,
    );
  }
  if (undetected < measured.undetected) {
    notes.push(`${key}: now ${undetected} undetected (recorded ${measured.undetected}) — tighten MEASURED in this PR.`);
  }
}

for (const key of Object.keys(MEASURED)) {
  if (!seen.has(key)) {
    failures.push(
      `${key}: registered here but produced no mutants — removed from stryker.config.mjs \`mutate\`, deleted, ` +
        `or entirely silenced.`,
    );
  }
}

console.log(rows.sort().join('\n'));
if (notes.length > 0) console.log('\n↑ ratchet ready:\n' + notes.map((n) => `  - ${n}`).join('\n'));

if (failures.length > 0) {
  console.error('\n✖ assertion-strength ratchet breached:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  console.error(
    '\n  Fix the tests (assert the behavior the mutant changed), not the numbers. Which mutant lived:\n' +
      '  frontend/.stryker-tmp/reports/mutation.html\n',
  );
  process.exit(1);
}

console.log('\n✓ every mutated file holds its measured assertion-strength ratchet.');
