import { describe, expect, it } from 'vitest';
import {
  DEFAULT_JOURNAL_PAGE_SIZE,
  DEFAULT_REVISION_PAGE_SIZE,
  parseJournalsQuery,
  parseRevisionsQuery,
} from './journal-query';

const ID = '0f000000-0000-4000-8000-000000000001';

describe('parseJournalsQuery', () => {
  it('reads the branch and the search, and drops what is neither', () => {
    const read = (query: string) => parseJournalsQuery(new URLSearchParams(query));
    const branch = '0B100000-0000-4000-8000-00000000000A';
    expect(read(`branch_id=${branch}&q=%20rent%20`)).toMatchObject({
      branchId: branch.toLowerCase(),
      search: 'rent',
    });
    expect(read('branch_id=head-office&q=%20')).toMatchObject({ branchId: null, search: null });
    expect(read(`q=${'x'.repeat(120)}`).search).toHaveLength(100);
  });

  it('defaults the size to 20 and the revisions to 10', () => {
    expect(DEFAULT_JOURNAL_PAGE_SIZE).toBe(20);
    expect(DEFAULT_REVISION_PAGE_SIZE).toBe(10);
    expect(parseJournalsQuery(new URLSearchParams('')).size).toBe(20);
    expect(parseRevisionsQuery(new URLSearchParams('')).size).toBe(10);
  });

  it('falls back to the default for a size outside PAGE_SIZES', () => {
    expect(parseJournalsQuery(new URLSearchParams('size=25')).size).toBe(20);
    expect(parseJournalsQuery(new URLSearchParams('size=40')).size).toBe(40);
  });

  it('keeps a known status and drops an unknown one', () => {
    expect(parseJournalsQuery(new URLSearchParams('status=PENDING_APPROVAL')).status).toBe(
      'PENDING_APPROVAL',
    );
    expect(parseJournalsQuery(new URLSearchParams('status=pending')).status).toBeNull();
  });

  it('keeps a uuid cursor and reads the trail', () => {
    const query = parseJournalsQuery(
      new URLSearchParams(`cursor=${ID}&trail=${encodeURIComponent('["","' + ID + '"]')}`),
    );
    expect(query).toMatchObject({ cursor: ID, trail: ['', ID], malformed: false });
  });

  it('treats a non-uuid cursor as malformed, with no cursor and an empty trail', () => {
    expect(parseJournalsQuery(new URLSearchParams('cursor=abc'))).toMatchObject({
      cursor: null,
      trail: [],
      malformed: true,
    });
  });

  it('flags a malformed trail', () => {
    expect(parseJournalsQuery(new URLSearchParams('trail=not-json'))).toMatchObject({
      trail: [],
      malformed: true,
    });
  });

  it('keeps valid ISO dates as the window', () => {
    expect(parseJournalsQuery(new URLSearchParams('from=2026-08-01&to=2026-09-01'))).toMatchObject({
      from: '2026-08-01',
      to: '2026-09-01',
      rangeInverted: false,
    });
  });

  it('drops both dates and flags an inverted window', () => {
    expect(parseJournalsQuery(new URLSearchParams('from=2026-09-01&to=2026-08-01'))).toMatchObject({
      from: null,
      to: null,
      rangeInverted: true,
    });
  });

  it('drops a calendar-impossible date', () => {
    expect(parseJournalsQuery(new URLSearchParams('from=2026-02-30')).from).toBeNull();
  });

  it('keeps a single open-ended date without flagging the window', () => {
    expect(parseJournalsQuery(new URLSearchParams('from=2026-08-01'))).toMatchObject({
      from: '2026-08-01',
      to: null,
      rangeInverted: false,
    });
  });
});

describe('parseRevisionsQuery', () => {
  it('reads page and size, with the default page 0 and a listed size', () => {
    expect(parseRevisionsQuery(new URLSearchParams('page=2&size=20'))).toEqual({
      page: 2,
      size: 20,
    });
    expect(parseRevisionsQuery(new URLSearchParams('page=-1&size=7'))).toEqual({
      page: 0,
      size: 10,
    });
  });
});
