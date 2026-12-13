/**
 * Formats a retention period in days for the public `/privasi` policy page (F-42).
 * Adds human-friendly month/year equivalents only for exact canonical defaults so
 * custom admin settings never display misleading approximations.
 */
export function formatRetentionDays(days: number): string {
  switch (days) {
    case 90:
      return "90 hari (3 bulan)";
    case 180:
      return "180 hari (6 bulan)";
    case 365:
      return "365 hari (12 bulan)";
    case 730:
      return "730 hari (2 tahun)";
    default:
      return `${days} hari`;
  }
}
