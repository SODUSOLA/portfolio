import { describe, expect, it } from 'vitest';
import { formatDay, formatPartialDate, formatPeriod } from './format';

describe('date formatting', () => {
  it('formats YYYY-MM and YYYY', () => {
    expect(formatPartialDate('2026-09')).toBe('Sep 2026');
    expect(formatPartialDate('2023')).toBe('2023');
  });

  it('formats a period, with "Present" for an open end', () => {
    expect(formatPeriod('2024-01', '2024-11')).toBe('Jan 2024 – Nov 2024');
    expect(formatPeriod('2024-01', null)).toBe('Jan 2024 – Present');
  });

  it('formats an ISO timestamp in UTC (same text on server and browser)', () => {
    expect(formatDay('2025-03-14T23:59:59.000Z')).toBe('14 Mar 2025');
    expect(formatDay('2025-01-02T00:00:00.000Z')).toBe('2 Jan 2025');
  });
});
