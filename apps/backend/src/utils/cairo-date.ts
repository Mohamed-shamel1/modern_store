const CAIRO_TZ = 'Africa/Cairo';

/**
 * Formats any Date as YYYY-MM-DD in Africa/Cairo timezone.
 */
export function formatCairoDayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CAIRO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Resolves the exact UTC offset (in minutes) for Africa/Cairo on a given UTC instant.
 * Handles both standard time (UTC+2) and Egyptian DST (UTC+3, late April – late October).
 */
function getCairoOffsetMinutes(utcInstant: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CAIRO_TZ,
    timeZoneName: 'longOffset',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(utcInstant);
  const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+02:00';
  const match = /GMT([+-])(\d{2}):(\d{2})/i.exec(tzPart);
  if (!match) return 120;
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

/**
 * Converts a Cairo wall-clock calendar day (YYYY-MM-DD) into the exact UTC Date
 * representing 00:00:00.000 Africa/Cairo on that day (DST-aware including transition nights).
 */
export function getCairoStartOfDayUtc(dayKey: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number);
  const wallUtc = new Date(Date.UTC(y!, m! - 1, d!, 0, 0, 0));
  const firstOffsetMin = getCairoOffsetMinutes(wallUtc);
  const candidate = new Date(wallUtc.getTime() - firstOffsetMin * 60 * 1000);
  // Re-evaluate offset at candidate instant so midnight DST transitions resolve cleanly
  const finalOffsetMin = getCairoOffsetMinutes(candidate);
  return finalOffsetMin === firstOffsetMin
    ? candidate
    : new Date(wallUtc.getTime() - finalOffsetMin * 60 * 1000);
}
