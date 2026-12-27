import { parseCursorPaging } from '@/lib/api/cursor-paging';
import { daysInclusive, fromWireDate, isoTodayIn, toWireDate } from '@/lib/accounting/wire-date';
import { UUID_PATTERN } from '@/lib/api/wire';
import { JOURNAL_ENTRY_TYPES, knownValue } from '@/modules/accounting/reference-data';

/** The search's default page size: 20 is in `PAGE_SIZES`. */
export const DEFAULT_POSTED_PAGE_SIZE = 20;
/** The longest window the platform reads, inclusive of both ends (`ReportWindowPolicy`). */
export const MAX_WINDOW_DAYS = 366;

/** A keyset cursor the platform issues: `<yyyy-MM-dd>.<lower-case uuid>` (`formatJournalCursor`). */
const JOURNAL_CURSOR_PATTERN =
  /^(\d{4}-\d{2}-\d{2})\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** An entry number as the URL jump takes it: digits only, no leading zero, at most 18 digits. */
const ENTRY_NUMBER_PATTERN = /^[1-9]\d{0,17}$/;

export interface PostedJournalsQuery {
  /** The cursor of the page to show, or `null` for the first page. */
  cursor: string | null;
  /** Cursors of the pages before this one (`''` is the first page). */
  trail: readonly string[];
  size: number;
  /** ISO `yyyy-MM-dd` window ends, `null` when absent or not a calendar date. */
  from: string | null;
  to: string | null;
  /** A lower-case branch uuid, or `null` for no branch filter. */
  branchId: string | null;
  /** A `JournalEntryType`; any other value is ignored. */
  entryType: string | null;
  /** The cursor or trail in the URL was not usable; the list shows a note and the first page. */
  malformed: boolean;
}

/** An ISO `yyyy-MM-dd` calendar date, or `null` for anything else (including `2026-02-30`). */
function isoDate(value: string | null): string | null {
  if (value === null || value === '') return null;
  try {
    toWireDate(value);
    return value;
  } catch {
    return null;
  }
}

/** True for a cursor the platform could have issued (R13): a real calendar date, a dot, a lower-case uuid. */
export function isJournalCursor(value: string): boolean {
  const match = JOURNAL_CURSOR_PATTERN.exec(value);
  if (!match) return false;
  try {
    toWireDate(match[1] ?? '');
    return true;
  } catch {
    return false;
  }
}

/**
 * URL → the search query. A cursor or trail that is not usable makes the page malformed: the first
 * page is shown with no cursor and no trail (R13), so no request carries it.
 */
export function parsePostedJournalsQuery(params: URLSearchParams): PostedJournalsQuery {
  const paging = parseCursorPaging(params, DEFAULT_POSTED_PAGE_SIZE);
  const cursorUsable = paging.cursor === null || isJournalCursor(paging.cursor);
  const malformed = paging.malformed || !cursorUsable;
  const branch = params.get('branch_id');
  const branchId = branch !== null && UUID_PATTERN.test(branch) ? branch.toLowerCase() : null;
  return {
    cursor: malformed ? null : paging.cursor,
    trail: malformed ? [] : paging.trail,
    size: paging.size,
    from: isoDate(params.get('from')),
    to: isoDate(params.get('to')),
    branchId,
    entryType: knownValue(JOURNAL_ENTRY_TYPES, params.get('entry_type')),
    malformed,
  };
}

/**
 * The reference date of a window: the business date (`dd-MM-yyyy`) as ISO, else today in the
 * organisation's zone (R10).
 */
export function referenceDate(
  businessDateWire: string | null,
  timeZone: string,
  now: Date = new Date(),
): string {
  if (businessDateWire !== null) {
    try {
      return fromWireDate(businessDateWire);
    } catch {
      // An unreadable business date falls through to today, as a missing one does.
    }
  }
  return isoTodayIn(timeZone, now);
}

/**
 * Fills the missing end of a window (R10). A missing `to` is the reference when it is not before
 * `from`, else `from`; a missing `from` is 1 January of the `to` year (the year to date by default).
 */
export function completeWindow(
  from: string | null,
  to: string | null,
  reference: string,
): { from: string; to: string } {
  const end = to ?? (from === null || reference >= from ? reference : from);
  const start = from ?? `${end.slice(0, 4)}-01-01`;
  return { from: start, to: end };
}

/** A window the platform would refuse (R11): `to` before `from`, or over 366 days inclusive. */
export function windowProblem(from: string, to: string): 'inverted' | 'tooWide' | null {
  if (to < from) return 'inverted';
  if (daysInclusive(from, to) > MAX_WINDOW_DAYS) return 'tooWide';
  return null;
}

/** A journal entry number as the number jump accepts it (R15). */
export function isEntryNumber(value: string | null): value is string {
  return value !== null && ENTRY_NUMBER_PATTERN.test(value);
}
