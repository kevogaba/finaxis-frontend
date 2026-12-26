import { describe, expect, it, vi } from 'vitest';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));

const { memberConsentsSchema } = await import('./consent-contract');
const { getMemberConsents } = await import('./consent-service');

const entry = {
  id: '1e700000-0000-4000-8000-000000000001',
  purpose: 'MARKETING',
  channel: null,
  granted: false,
  method: 'SMS',
  wording_version: '2026-01',
  recorded_at: '2026-01-12T08:46:00Z',
  recorded_by: '1e700000-0000-4000-8000-000000000009',
  given_on: '03-02-2019',
};

describe('the consents of a member', () => {
  it('reads what is in force and one page of the history', () => {
    const page = {
      number: 0,
      size: 10,
      total_items: 1,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    };
    const read = memberConsentsSchema.parse({
      member_id: 'm-1',
      current: [entry],
      history: { items: [entry], page },
    });
    expect(read.current[0]).toEqual({
      id: entry.id,
      purpose: 'MARKETING',
      channel: null,
      granted: false,
      method: 'SMS',
      wording: '2026-01',
      recordedAt: entry.recorded_at,
      givenOn: '03-02-2019',
    });
    expect(read.history.page.totalItems).toBe(1);
  });

  it('asks for the page it was given', async () => {
    await getMemberConsents('m-1', { page: 2, size: 10 });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/members/m-1/consents?page=2&size=10',
      memberConsentsSchema,
    );
  });
});
