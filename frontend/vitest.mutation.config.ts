import { defineConfig } from 'vitest/config';

/**
 * Vitest entry point used ONLY by the mutation gate (`pnpm mutation`).
 *
 * The per-package `pnpm test` runs vitest once per workspace package (via turbo); Stryker needs a
 * single vitest project that sees every *pure* unit test at once, so it can run the whole suite
 * against each mutant. Scope is deliberately narrow — `packages/core` (pure logic) and
 * `packages/api` (envelope + URL resolution): plain, boot-free tests that run in milliseconds.
 * UI/app packages stay out; a mutation gate is only honest where the tests are fast and pure.
 */
export default defineConfig({
  test: {
    include: ['packages/core/src/**/*.test.ts', 'packages/api/src/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: false,
  },
});
