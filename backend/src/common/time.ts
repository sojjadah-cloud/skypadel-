import { DateTime } from 'luxon';
import { env } from '../config/env.js';

export const CLUB_TZ = env.CLUB_TIMEZONE;

/** Parse a YYYY-MM-DD business date in the club's timezone (start of day). */
export function businessDate(date: string): DateTime {
  const dt = DateTime.fromISO(date, { zone: CLUB_TZ });
  if (!dt.isValid || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Invalid date ${date}`);
  return dt.startOf('day');
}

export const nowInClub = () => DateTime.now().setZone(CLUB_TZ);

export const todayInClub = () => nowInClub().toISODate()!;

/**
 * The business date a moment belongs to, given that late-night hours (before the
 * earliest opening minute of the previous day's schedule rolls over) belong to the
 * previous day. With hours like 16:00–02:00, 01:00 on the 5th belongs to the 4th.
 */
export function businessDateOf(instant: Date, rolloverMinute = 6 * 60): string {
  const dt = DateTime.fromJSDate(instant).setZone(CLUB_TZ);
  const minutes = dt.hour * 60 + dt.minute;
  return (minutes < rolloverMinute ? dt.minus({ days: 1 }) : dt).toISODate()!;
}

export function addMinutes(date: DateTime, minutes: number) {
  return date.plus({ minutes });
}
