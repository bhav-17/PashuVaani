/**
 * Consistent single-decimal formatting for milk yield figures across all screens
 * so values like 0.1 L, 2.5 L, and 4.0 L align cleanly in tabular columns.
 */
export function formatLitres(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  return value.toFixed(1);
}
