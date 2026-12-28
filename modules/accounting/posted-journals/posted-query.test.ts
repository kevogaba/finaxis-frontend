import { describe, expect, it } from 'vitest';

import {
  completeWindow,
  DEFAULT_POSTED_PAGE_SIZE,
  isEntryNumber,
  isJournalCursor,
  parsePostedJournalsQuery,
  referenceDate,
  windowProblem,
} from './posted-query';

const ID = '0f000000-0000-4000-8000-000000000001';
const BRANCH = '0b100000-0000-4000-8000-00000000000a';

const params = (query: string) => new URLSearchParams(query);

describe('parsePostedJournalsQuery', () => {
  it('reads a known entry type, and drops any other', () => {
    const read = (query: string) => parsePostedJournalsQuery(new URLSearchParams(query)).entryType;
    expect(read('entry_type=CLOSING')).toBe('CLOSING');
    expect(read('entry_type=closing')).toBeNull();
    expect(read('')).toBeNull();
  });

  it('defaults to a page of 20 with no window, branch or cursor', () => {
    expect(DEFAULT_POSTED_PAGE_SIZE).toBe(20);
    const query = parsePostedJournalsQuery(params(''));
    expect(query).toEqual({
      cursor: null,
      trail: [],
      size: 20,
      from: null,
      to: null,
      branchId: null,
      entryType: null,
      malformed: false,
    });
  });

  it('keeps a well-formed <date>.<uuid> cursor and its trail', () => {
    const query = parsePostedJournalsQuery(
      params(`cursor=2026-09-07.${ID}&trail=${encodeURIComponent('["","2026-09-08.' + ID + '"]')}`),
    );
    expect(query.cursor).toBe(`2026-09-07.${ID}`);
    expect(query.trail).toEqual(['', `2026-09-08.${ID}`]);
    expect(query.malformed).toBe(false);
  });

  it.each([
    ['abc'],
    ['2026-02-30.' + ID],
    ['2026-09-07.' + ID.toUpperCase()],
    ['2026-09-07.' + ID + '.x'],
  ])('treats the cursor %s as malformed: first page, no trail', (cursor) => {
    const query = parsePostedJournalsQuery(
      params(`cursor=${encodeURIComponent(cursor)}&trail=${encodeURIComponent('[""]')}`),
    );
    expect(query.malformed).toBe(true);
    expect(query.cursor).toBeNull();
    expect(query.trail).toEqual([]);
  });

  it('drops a branch_id that is not a uuid and lower-cases one that is', () => {
    expect(parsePostedJournalsQuery(params('branch_id=nope')).branchId).toBeNull();
    expect(parsePostedJournalsQuery(params(`branch_id=${BRANCH.toUpperCase()}`)).branchId).toBe(
      BRANCH,
    );
  });

  it('keeps the window only as valid ISO calendar dates', () => {
    const query = parsePostedJournalsQuery(params('from=2026-02-30&to=2026-09-07'));
    expect(query.from).toBeNull();
    expect(query.to).toBe('2026-09-07');
  });
});

describe('isJournalCursor', () => {
  it('accepts only a calendar date, a dot and a lower-case canonical uuid', () => {
    expect(isJournalCursor(`2026-09-07.${ID}`)).toBe(true);
    expect(isJournalCursor(`2024-02-29.${ID}`)).toBe(true);
    expect(isJournalCursor(`2026-02-29.${ID}`)).toBe(false);
    expect(isJournalCursor(`2026-09-07.${ID.toUpperCase()}`)).toBe(false);
    expect(isJournalCursor(ID)).toBe(false);
  });
});

describe('completeWindow', () => {
  it('defaults both ends to the year to date of the reference', () => {
    expect(completeWindow(null, null, '2026-09-07')).toEqual({
      from: '2026-01-01',
      to: '2026-09-07',
    });
  });

  it('ends a window missing its to at the reference, or at from when the reference is before it', () => {
    expect(completeWindow('2026-08-01', null, '2026-09-07')).toEqual({
      from: '2026-08-01',
      to: '2026-09-07',
    });
    expect(completeWindow('2026-10-01', null, '2026-09-07')).toEqual({
      from: '2026-10-01',
      to: '2026-10-01',
    });
  });

  it('starts a window missing its from on 1 January of the to year', () => {
    expect(completeWindow(null, '2025-03-31', '2026-09-07')).toEqual({
      from: '2025-01-01',
      to: '2025-03-31',
    });
  });

  it('keeps a complete window as given', () => {
    expect(completeWindow('2026-09-01', '2026-09-30', '2026-09-07')).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
    });
  });
});

describe('windowProblem', () => {
  it('flags an inverted window', () => {
    expect(windowProblem('2026-09-07', '2026-09-01')).toBe('inverted');
  });

  it('flags a window over 366 days inclusive and allows exactly 366', () => {
    expect(windowProblem('2025-09-06', '2026-09-07')).toBe('tooWide');
    expect(windowProblem('2025-09-07', '2026-09-07')).toBeNull();
  });

  it('accepts a single day', () => {
    expect(windowProblem('2026-09-07', '2026-09-07')).toBeNull();
  });
});

describe('referenceDate', () => {
  it('uses the business date when one is given (dd-MM-yyyy)', () => {
    expect(referenceDate('07-09-2026', 'UTC')).toBe('2026-09-07');
  });

  it('falls back to today in the zone when there is no business date', () => {
    expect(referenceDate(null, 'UTC', new Date('2026-12-17T10:00:00Z'))).toBe('2026-12-17');
  });
});

describe('isEntryNumber', () => {
  it('accepts a positive whole number of up to 18 digits', () => {
    expect(isEntryNumber('1001')).toBe(true);
    expect(isEntryNumber('999999999999999999')).toBe(true);
  });

  it.each([['0'], ['01'], ['1e3'], ['-1'], ['1000000000000000000'], [''], [null]])(
    'rejects %s',
    (value) => {
      expect(isEntryNumber(value)).toBe(false);
    },
  );
});
