import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));

const { getLatestExit, listMemberExits } = await import('./exit-service');
const { exitPageSchema } = await import('./exit-contract');

const MEMBER = '1e000000-0000-4000-8000-000000000001';
const USER = '10000000-0000-4000-8000-000000000001';
const wire = {
  id: '1ee00000-0000-4000-8000-000000000001',
  member_id: MEMBER,
  kind: 'DECEASED',
  status: 'REQUESTED',
  notice_given_on: '20-12-2026',
  effective_on: '20-12-2026',
  days_remaining: 0,
  previous_status: 'ACTIVE',
  death_record_document_id: null,
  signed_form_document_id: null,
  resolution_reference: null,
  missing_evidence: ['DEATH_RECORD'],
  clearance: [{ product: 'savings', reasons: ['BALANCE_HELD'] }],
  ready_to_complete: false,
  nominees_to_call: [
    {
      related_party_id: '1e200000-0000-4000-8000-000000000001',
      full_name: 'Baraka',
      contact: null,
    },
  ],
  withdrawal: { requested_by: USER, requested_at: '2026-12-21T08:00:00Z', reason: 'A mistake.' },
  dropped_cancellations: [
    {
      outcome: 'REJECTED',
      requested_by: USER,
      requested_at: '2026-12-20T08:00:00Z',
      reason: 'A mistake.',
      decided_by: USER,
      decided_at: '2026-12-20T09:00:00Z',
      rejection_reason: 'It is not.',
    },
  ],
  maker_ids: [USER],
  requested_by: USER,
  requested_at: '2026-12-20T07:00:00Z',
  decided_by: null,
  decided_at: null,
  row_version: 3,
};
const page = {
  number: 0,
  size: 1,
  total_items: 1,
  total_pages: 1,
  has_next: false,
  has_previous: false,
};

beforeEach(() => {
  apiGet.mockReset();
});

describe('a member’s exits', () => {
  it('reads the whole row', () => {
    const [exit] = exitPageSchema.parse({ items: [wire], page }).items;
    expect(exit).toMatchObject({
      noticeGivenOn: '20-12-2026',
      daysRemaining: 0,
      missingEvidence: ['DEATH_RECORD'],
      clearance: [{ product: 'savings', reasons: ['BALANCE_HELD'] }],
      nomineesToCall: [{ fullName: 'Baraka', contact: null }],
      withdrawal: { requestedBy: USER, reason: 'A mistake.' },
      droppedCancellations: [{ outcome: 'REJECTED', rejectionReason: 'It is not.' }],
      makerIds: [USER],
      rowVersion: 3,
    });
    // A platform from before it named them.
    const { maker_ids: _, ...older } = wire;
    expect(exitPageSchema.parse({ items: [older], page }).items[0]?.makerIds).toEqual([]);
  });

  it('asks for the newest one, or a page', async () => {
    apiGet.mockResolvedValue({ items: [], page });
    expect(await getLatestExit(MEMBER)).toBeNull();
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/members/${MEMBER}/exits?page=0&size=1`,
      exitPageSchema,
    );
    await listMemberExits(MEMBER, { page: 1, size: 20 });
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/members/${MEMBER}/exits?page=1&size=20`,
      exitPageSchema,
    );
  });
});
