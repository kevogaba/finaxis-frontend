import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackendProfile } from '@/auth/context.types';

const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));

const getOrganisationTimeZone = vi.fn();
vi.mock('@/lib/api/lookups', () => ({
  getOrganisationTimeZone: () => getOrganisationTimeZone() as unknown,
}));

const getBusinessDate = vi.fn();
vi.mock('@/modules/administration/business-date/business-date-service', () => ({
  getBusinessDate: () => getBusinessDate() as unknown,
}));

const postedBranchOptions = vi.fn();
vi.mock('@/modules/accounting/posted-journals/posted-service', () => ({
  postedBranchOptions: (scope: unknown, profile: unknown) =>
    postedBranchOptions(scope, profile) as unknown,
}));

vi.mock('@/lib/api/load', () => ({
  load: async (promise: Promise<unknown>) => {
    try {
      return { ok: true, value: await promise };
    } catch {
      return { ok: false, problem: {} };
    }
  },
}));

const { loadReportContext } = await import('./report-context');

const VIEW = 'accounting_report.view';
const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';

function resolved(permissions: string[], scopes: BackendProfile['permission_scopes'] = []) {
  const profile = {
    user_id: 'me-1',
    permissions,
    permission_scopes: scopes,
    selected_branch: { id: HEAD_OFFICE, name: 'Head Office' },
    branches: [],
  } as unknown as BackendProfile;
  getCurrentContextProfile.mockResolvedValue({ kind: 'resolved', profile });
  return profile;
}

describe('loadReportContext', () => {
  beforeEach(() => {
    getCurrentContextProfile.mockReset();
    getOrganisationTimeZone.mockReset().mockResolvedValue('Africa/Nairobi');
    getBusinessDate.mockReset().mockResolvedValue({ date: '07-09-2026' });
    postedBranchOptions.mockReset().mockResolvedValue([]);
  });

  it('forbidden without accounting_report.view anywhere', async () => {
    resolved(['journal.view']);
    await expect(loadReportContext()).resolves.toEqual({ kind: 'forbidden' });
    expect(postedBranchOptions).not.toHaveBeenCalled();
  });

  it('forbidden when the context did not resolve', async () => {
    getCurrentContextProfile.mockResolvedValue({ kind: 'redirect-to-context-selection' });
    await expect(loadReportContext()).resolves.toEqual({ kind: 'forbidden' });
  });

  it("reference is the business date as ISO, else today in the organisation's zone", async () => {
    resolved([VIEW]);
    const ready = await loadReportContext();
    expect(ready).toMatchObject({
      kind: 'ready',
      reference: '2026-09-07',
      selectedBranchId: HEAD_OFFICE,
    });

    getBusinessDate.mockRejectedValue(new Error('unavailable'));
    const today = await loadReportContext();
    expect(today).toMatchObject({ kind: 'ready' });
    if (today.kind !== 'ready') throw new Error('expected ready');
    expect(today.reference).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('lists the branch options from the report scope', async () => {
    resolved([VIEW], [
      { code: VIEW, scope: 'BRANCH', branch_ids: [HEAD_OFFICE] },
    ] as BackendProfile['permission_scopes']);
    await loadReportContext();
    expect(postedBranchOptions).toHaveBeenCalledWith(
      { tenantWide: false, branchIds: [HEAD_OFFICE] },
      expect.anything(),
    );
  });
});
