import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));

const {
  getMember,
  getMemberDocuments,
  getMemberEmployments,
  getMemberIdentifiers,
  getMemberRelatedParties,
  getMemberSignatories,
  listMandates,
} = await import('./member-record-service');

const ID = '1e000000-0000-4000-8000-000000000001';

describe('member record reads', () => {
  beforeEach(() => apiGet.mockReset().mockResolvedValue({}));

  it.each([
    [getMember, `/api/v1/members/${ID}`],
    [getMemberIdentifiers, `/api/v1/members/${ID}/identifiers`],
    [getMemberRelatedParties, `/api/v1/members/${ID}/related-parties`],
    [getMemberEmployments, `/api/v1/members/${ID}/employments`],
    [getMemberDocuments, `/api/v1/members/${ID}/documents`],
    [getMemberSignatories, `/api/v1/members/${ID}/signatories`],
  ])('reads %o', async (read, path) => {
    await read(ID);
    expect(apiGet).toHaveBeenCalledWith(path, expect.anything());
  });

  it('reads one page of the members a person signs for', async () => {
    await listMandates(ID, { page: 1, size: 20 });
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/members/${ID}/mandates?page=1&size=20`,
      expect.anything(),
    );
  });
});
