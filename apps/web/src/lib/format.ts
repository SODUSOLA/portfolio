const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-09` -> "Sep 2026", `2026` -> "2026". Input is already validated (YYYY or YYYY-MM). */
export function formatPartialDate(value: string): string {
  const [year, month] = value.split('-');
  const name = month ? MONTHS[Number(month) - 1] : undefined;
  return name ? `${name} ${year}` : (year ?? value);
}

/** "Sep 2026 – Nov 2026", or "Sep 2026 – Present" when `end` is null. */
export function formatPeriod(start: string, end: string | null): string {
  return `${formatPartialDate(start)} – ${end ? formatPartialDate(end) : 'Present'}`;
}

/** ISO timestamp -> "14 Mar 2025". Always UTC, so server and browser render the same text. */
export function formatDay(iso: string): string {
  const date = new Date(iso);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
