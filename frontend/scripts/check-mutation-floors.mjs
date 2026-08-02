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
 * Fail-closed by construction, over a four-way taxonomy of Stryker's mutant status:
 *   - DETECTED (`Killed`, `Timeout`): an assertion noticed. Fine.
 *   - UNDETECTED (`Survived`, `NoCoverage`, `Ignored`) — the ratchet's numerator. `Ignored` (i.e.
 *     `// Stryker disable`) is kept here on purpose, unlike some other mutation gates: it is our
 *     own anti-"disable to dodge the gate" design, so silencing a mutant must cost exactly what
 *     failing to kill it costs, or the disable comment becomes a bypass.
 *   - NEUTRAL (`RuntimeError`, `CompileError`): the mutant or the toolchain broke — that is a
 *     "quality of the mutant" signal, not "quality of the assertion". Folding it into undetected
 *     points the gate at the wrong fix (a sibling team hit exactly this and chased phantom test
 *     gaps). Excluded from the UNDETECTED COUNT (the ratchet's numerator) and printed separately,
 *     for observation only — neutral mutants do not contribute to the numerator. A status flip
 *     INTO neutral (e.g. `Survived` -> `RuntimeError`) can therefore lower the observed undetected
 *     count and fire the "tighten MEASURED" hint below; the exit code is unaffected either way.
 *   - ERROR (`Pending`, or any status string not in the three sets above): a hard fail-closed
 *     error, non-zero exit, before any bucket is touched. This is what catches a future Stryker
 *     upgrade that renames or adds a status out from under this categorization — an unrecognized
 *     status must never be silently absorbed into "undetected" or "neutral".
 *   - The SIZE FLOOR (the anti-silencing check below) compares against the RAW mutant count —
 *     `entry.mutants.length`, neutral included — never the neutral-excluded count. MEASURED was
 *     recorded against the full population, and a mutant flipping Killed/Survived -> RuntimeError
 *     does not shrink the file's raw mutant count, so raw is the stable, tamper-resistant
 *     denominator. Using the neutral-excluded count here would let a status-only regression (some
 *     mutants starting to error instead of running) masquerade as file silencing — or, for a new
 *     unregistered file whose mutants are ALL neutral, let a zero neutral-excluded count take the
 *     barrel-file skip path and dodge the "not registered" check entirely.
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

/** See the four-way taxonomy in the file header for the "why" behind each bucket. */
const DETECTED = new Set(['Killed', 'Timeout']);
const UNDETECTED = new Set(['Survived', 'NoCoverage', 'Ignored']);
const NEUTRAL = new Set(['RuntimeError', 'CompileError']);
const KNOWN = new Set([...DETECTED, ...UNDETECTED, ...NEUTRAL]);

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
    if (!KNOWN.has(m.status)) {
      die(
        `${file}: mutant ${m.id ?? '?'} has status "${m.status}", which is not one of ` +
          `${[...KNOWN].join('/')} — either Stryker's own \`Pending\` (a run that did not finish) ` +
          `or a status this gate does not recognize (Stryker may have renamed/added one). Fix the ` +
          `run, or extend the categorization in check-mutation-floors.mjs — never assume a bucket.`,
      );
    }
  }
}

const normalize = (p) => p.split('\\').join('/');
const seen = new Map();
const failures = [];
const notes = [];
const rows = [];
const neutralRows = [];

for (const [file, entry] of Object.entries(report.files)) {
  const key = normalize(file);
  const rawTotal = entry.mutants.length;
  const neutralCount = entry.mutants.filter((m) => NEUTRAL.has(m.status)).length;
  if (neutralCount > 0) {
    neutralRows.push(`${key.padEnd(34)} ${String(neutralCount).padStart(2)} neutral (RuntimeError/CompileError) — excluded from undetected, observe only`);
  }
  if (rawTotal === 0) continue; // e.g. a barrel file: mutated glob matched it, nothing to mutate
  const counted = entry.mutants.filter((m) => !NEUTRAL.has(m.status));
  const undetected = counted.filter((m) => !DETECTED.has(m.status)).length;
  seen.set(key, { total: rawTotal, undetected });

  const measured = MEASURED[key];
  if (measured === undefined) {
    failures.push(
      `${key}: mutated but not registered — add { mutants: ${rawTotal}, undetected: ${undetected} } to MEASURED ` +
        `(new files enter the gate by default; that is the point).`,
    );
    continue;
  }

  const countOk = undetected <= measured.undetected;
  const sizeOk = rawTotal >= measured.mutants;
  rows.push(
    `${countOk && sizeOk ? '✓' : '✖'} ${key.padEnd(34)} ${String(undetected).padStart(2)} undetected ` +
      `(max ${measured.undetected}) of ${String(rawTotal).padStart(3)} mutants (min ${measured.mutants})`,
  );

  if (!countOk) {
    failures.push(
      `${key}: ${undetected} undetected mutant(s) > ${measured.undetected} recorded — ` +
        `${undetected - measured.undetected} line change(s) here altered behavior and no assertion noticed.`,
    );
  }
  if (!sizeOk) {
    failures.push(
      `${key}: only ${rawTotal} mutants, was ${measured.mutants} — mutants were removed or silenced ` +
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
if (neutralRows.length > 0) console.log('\n○ neutral (excluded from undetected, observation only):\n' + neutralRows.sort().join('\n'));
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
