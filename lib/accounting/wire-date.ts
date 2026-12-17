/**
 * Wire dates. Query and response dates travel as `dd-MM-yyyy` on the accounting API (AG-6); the
 * app works in ISO `yyyy-MM-dd`. Both directions reject calendar-impossible dates.
 */

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WIRE_PATTERN = /^(\d{2})-(\d{2})-(\d{4})$/;

interface CalendarDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

function assertCalendarDate({ year, month, day }: CalendarDate): void {
  const date = new Date(Date.UTC(2000, 0, 1));
  date.setUTCFullYear(year, month - 1, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError('Date does not exist in the calendar');
  }
}

/** Converts an ISO `yyyy-MM-dd` date to the wire `dd-MM-yyyy` form. */
export function toWireDate(iso: string): string {
  const match = ISO_PATTERN.exec(iso);
  if (!match) throw new RangeError('Date must be yyyy-MM-dd');
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  assertCalendarDate(date);
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/** Converts a wire `dd-MM-yyyy` date to ISO `yyyy-MM-dd`. */
export function fromWireDate(wire: string): string {
  const match = WIRE_PATTERN.exec(wire);
  if (!match) throw new RangeError('Date must be dd-MM-yyyy');
  const date = { year: Number(match[3]), month: Number(match[2]), day: Number(match[1]) };
  assertCalendarDate(date);
  return `${match[3]}-${match[2]}-${match[1]}`;
}
