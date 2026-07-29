/**
 * Runtime color values (for icon `color` props and other places that need a hex, not a className).
 * Kept aligned with the tailwind palette in apps/web/tailwind.config.cjs — the DS-drift gate
 * (scripts/check-ds-drift.mjs) fails CI if this mirror drifts.
 *
 * This is a brand-NEUTRAL placeholder palette (slate). Swap these values (and the matching tokens
 * in the tailwind config) for your own brand colors.
 */
// Each token carries its role AND its anti-usage ("do not use for…") — agents pick from
// documented roles instead of guessing by hue; without the anti-usage line, models reliably
// repurpose accent colors for emphasis.
export const colors = {
  /** Primary text. Do not use for backgrounds or borders. */
  ink: '#1e293b',
  /** Secondary/supporting text, inactive icons. Do not use for primary copy. */
  inkMuted: '#64748b',
  /** Text/icons on dark or brand surfaces. Do not use as a page background token (use surface). */
  white: '#ffffff',
  /** Subtle brand tint: selected states, soft fills. Do not use for text (contrast too low). */
  brand200: '#cbd5e1',
  /** Brand accent: active icons, links, highlights. Do not use for body text. */
  brand500: '#475569',
  /** Brand emphasis: primary buttons, strong accents. Do not use for large area fills. */
  brand600: '#334155',
  /** Rating stars only. Do not repurpose as a generic warning color. */
  star: '#f59e0b',
  /** Sale/destructive badge only. Never for brand emphasis, links, or success states. */
  badgeSale: '#ef4444',
  /** Decorative illustration accent. Do not use for interactive elements. */
  decoPurple: '#94a3b8',
  /** Hero gradient start. Pair only with heroTo; not a standalone fill. */
  heroFrom: '#475569',
  /** Hero gradient end. Pair only with heroFrom; not a standalone fill. */
  heroTo: '#1e293b',
} as const;
