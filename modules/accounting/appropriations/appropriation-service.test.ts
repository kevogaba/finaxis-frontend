import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROPRIATION_ID, appropriation, REQUEST_ID } from './appropriation-fixtures';

vi.mock('server-only', () => ({}));
const apiGet = vi.fn();
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (path: unknown) => apiGet(path) as unknown,
  apiGetFresh: (path: unknown) => apiGet(path) as unknown,
}));
const listPostedJournals = vi.fn();
const getJournalLineage = vi.fn();
vi.mock('../posted-journals/posted-service', () => ({
  listPostedJournals: (query: unknown) => listPostedJournals(query) as unknown,
  getJournalLineage: (id: unknown) => getJournalLineage(id) as unknown,
}));

const service = await import('./appropriation-service');
const { parseAppropriationListQuery } = await import('./appropriation-query');

describe('appropriation service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists a page with a known status and drops an unknown one', async () => {
    await service.listAppropriations(
      parseAppropriationListQuery(new URLSearchParams('status=POSTED&page=1')),
    );
    expect(apiGet).toHaveBeenLastCalledWith(
      '/api/v1/accounting/surplus-appropriations?status=POSTED&page=1&size=10',
    );
    expect(parseAppropriationListQuery(new URLSearchParams('status=NOPE'))).toEqual({
      page: 0,
      size: 10,
    });
  });

  it('reads one, and refuses a malformed id', async () => {
    await service.getAppropriation(APPROPRIATION_ID);
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/accounting/surplus-appropriations/${APPROPRIATION_ID}`,
    );
    await expect(service.getAppropriation('../users')).rejects.toThrow();
  });

  it("finds the journal by its posting request among the posting date's journals", async () => {
    listPostedJournals.mockResolvedValue({
      items: [
        { id: 'manual', entryType: 'MANUAL' },
        { id: 'other', entryType: 'APPROPRIATION' },
        { id: 'own', entryType: 'APPROPRIATION' },
      ],
    });
    getJournalLineage.mockImplementation((id: string) =>
      Promise.resolve({ postingRequest: { id: id === 'own' ? REQUEST_ID : 'x' } }),
    );
    const found = await service.findAppropriationJournal(
      appropriation({ status: 'POSTED', postingRequestId: REQUEST_ID }),
    );
    expect(listPostedJournals).toHaveBeenCalledWith(
      expect.objectContaining({ from: '2026-03-31', to: '2026-03-31' }),
    );
    expect(found?.id).toBe('own');
    expect(getJournalLineage).toHaveBeenCalledTimes(2);
  });

  it('gives up after twenty journals rather than reading them all', async () => {
    listPostedJournals.mockResolvedValue({
      items: Array.from({ length: 30 }, (_, n) => ({ id: String(n), entryType: 'APPROPRIATION' })),
    });
    getJournalLineage.mockResolvedValue({ postingRequest: { id: 'x' } });
    expect(
      await service.findAppropriationJournal(appropriation({ postingRequestId: REQUEST_ID })),
    ).toBeNull();
    expect(getJournalLineage).toHaveBeenCalledTimes(20);
  });

  it('knows the not-found code', () => {
    expect(service.isAppropriationNotFound('accounting.appropriation_not_found')).toBe(true);
    expect(service.isAppropriationNotFound('forbidden')).toBe(false);
  });
});
