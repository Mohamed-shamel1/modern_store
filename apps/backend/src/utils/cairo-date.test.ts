import { describe, expect, it } from 'vitest';
import { formatCairoDayKey, getCairoStartOfDayUtc } from './cairo-date.js';

describe('cairo-date DST-aware Africa/Cairo helpers (F4, #14)', () => {
  it('resolves winter midnight as UTC+2 (22:00 UTC previous day)', () => {
    const start = getCairoStartOfDayUtc('2026-01-15');
    expect(start.toISOString()).toBe('2026-01-14T22:00:00.000Z');
    expect(formatCairoDayKey(start)).toBe('2026-01-15');
  });

  it('resolves summer DST midnight as UTC+3 (21:00 UTC previous day)', () => {
    const start = getCairoStartOfDayUtc('2026-07-15');
    expect(start.toISOString()).toBe('2026-07-14T21:00:00.000Z');
    expect(formatCairoDayKey(start)).toBe('2026-07-15');
  });

  it('places 00:30 AM Cairo time in the correct calendar day in both summer and winter', () => {
    // 2026-07-14T21:30:00Z = 2026-07-15 00:30 Africa/Cairo (UTC+3)
    expect(formatCairoDayKey(new Date('2026-07-14T21:30:00.000Z'))).toBe('2026-07-15');
    // 2026-01-14T22:30:00Z = 2026-01-15 00:30 Africa/Cairo (UTC+2)
    expect(formatCairoDayKey(new Date('2026-01-14T22:30:00.000Z'))).toBe('2026-01-15');
  });
});
