import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUEST_ID } from './opening-fixtures';

const { listPostedJournals, getJournalLineage } = vi.hoisted(() => ({
  listPostedJournals: vi.fn<(query: unknown) => Promise<unknown>>(),
  getJournalLineage: vi.fn<(id: string) => Promise<unknown>>(),
}));
vi.mock('../posted-journals/posted-service', () => ({ listPostedJournals, getJournalLineage }));
const { findOpeningJournals } = await import('./opening-journals');

const batch = { openingDate: '31-08-2026', postingRequestId: REQUEST_ID };
const journal = (id: string, entryType: string, reverses: string | null = null) => ({
  id,
  entryType,
  reversesJournalEntryId: reverses,
});

describe('findOpeningJournals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getJournalLineage.mockImplementation((id) =>
      Promise.resolve({ postingRequest: { id: id === 'old' ? 'another' : REQUEST_ID } }),
    );
  });

  it("keeps this batch's journals and their reversals, not an earlier batch's", async () => {
    listPostedJournals.mockResolvedValueOnce({
      items: [
        journal('r1', 'REVERSAL', 'a'),
        journal('r0', 'REVERSAL', 'old'),
        journal('a', 'OPENING'),
        journal('old', 'OPENING'),
        journal('m', 'MANUAL'),
      ],
      nextCursor: null,
    });
    const found = await findOpeningJournals(batch);
    expect(found.posted.map((entry) => entry.id)).toEqual(['a']);
    expect(found.reversals.map((entry) => entry.id)).toEqual(['r1']);
    expect(found.partial).toBe(false);
    expect(listPostedJournals.mock.calls[0]?.[0]).toMatchObject({
      from: '2026-08-31',
      to: '2026-08-31',
    });
  });

  it('says it is partial when there is more than it looked at', async () => {
    listPostedJournals.mockResolvedValueOnce({ items: [], nextCursor: 'x' });
    expect((await findOpeningJournals(batch)).partial).toBe(true);
    listPostedJournals.mockResolvedValueOnce({
      items: Array.from({ length: 21 }, (_, index) => journal(String(index), 'OPENING')),
      nextCursor: null,
    });
    expect((await findOpeningJournals(batch)).partial).toBe(true);
    expect(getJournalLineage).toHaveBeenCalledTimes(20);
  });
});
