// Flat ESLint config (root, shared by every workspace package's `eslint src`).
// Non-type-checked recommended: fast, no project service needed.
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', '**/.next/**', '**/dist/**', '**/.turbo/**', '**/.expo/**'],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      // Allow intentional throwaway via leading underscore (e.g. unused catch binding).
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // No arbitrary Tailwind values in className (`text-[11px]`, `bg-[#fff]`, `w-[37px]`).
    // Agents that don't know the token set default to the most specific value they can
    // generate — a hex or a pixel count — which is the main channel of design-token drift
    // (tokens live in apps/web/tailwind.config.cjs, mirrored by theme.ts + ds:check).
    // Fix: add/extend a token, never inline a value. Must stay "error": a warning never
    // stops an agent. Covers string literals and template chunks; cn()-built dynamic
    // strings are out of reach for this rule — reviewers watch those.
    files: ['apps/web/**/*.{jsx,tsx}', 'packages/app/**/*.{jsx,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name="className"] Literal[value=/\\[[^\\]]+\\]/]',
          message: 'Arbitrary Tailwind value in className — add a design token (tailwind.config.cjs + theme.ts) instead.',
        },
        {
          selector: 'JSXAttribute[name.name="className"] TemplateElement[value.raw=/\\[[^\\]]+\\]/]',
          message: 'Arbitrary Tailwind value in className — add a design token (tailwind.config.cjs + theme.ts) instead.',
        },
      ],
    },
  },
);
