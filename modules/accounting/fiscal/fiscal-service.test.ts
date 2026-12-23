import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import type { PermissionHolder } from '@/auth/permissions';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args) as unknown,
}));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
  unstable_rethrow: () => undefined,
}));

const service = await import('./fiscal-service');

const ID = '0d000000-0000-4000-8000-000000000001';
const USER = '0e000000-0000-4000-8000-000000000001';

/** Parses `raw` with the schema the call site passes, so a schema miss rejects like the real apiGet. */
const wire =
  (raw: unknown) =>
  (_path: string, schema: z.ZodType): Promise<unknown> =>
    Promise.resolve().then(() => schema.parse(raw));

const page = (items: unknown[]) => ({
  items,
  page: {
    number: 0,
    size: 1,
    total_items: items.length,
    total_pages: 1,
    has_next: false,
    has_previous: false,
  },
});

const request = (status: string) => ({
  id: '0d000000-0000-4000-8000-000000000003',
  fiscal_period_id: ID,
  status,
  close_before_period_end: false,
  request_reason: 'Month end close',
  requested_by: USER,
  requested_at: '2027-04-02T09:15:00Z',
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  row_version: 1,
});

const setting = (value: string | null) => ({
  key: 'require_maker_checker_for_period_close',
  value,
  value_type: 'BOOLEAN',
  sensitive: false,
  platform_admin_only: false,
  is_default: value === null,
  label: 'Maker-checker for period close',
  description: null,
  group: 'accounting',
});

const withSettings: PermissionHolder = {
  permissions: ['settings.view'],
  tenantPermissions: ['settings.view'],
};
const withoutSettings: PermissionHolder = { permissions: [], tenantPermissions: [] };

describe('fiscal calendar service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists years with page and size', async () => {
    apiGet.mockResolvedValueOnce(page([]));
    await service.listFiscalYears({ page: 0, size: 20 });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/accounting/fiscal-years?page=0&size=20',
      expect.anything(),
    );
  });

  it('reads one year by a validated id; a malformed id rejects before any request', async () => {
    apiGet.mockResolvedValueOnce({});
    await service.getFiscalYear(ID);
    expect(apiGet).toHaveBeenCalledWith(`/api/v1/accounting/fiscal-years/${ID}`, expect.anything());
    await expect(service.getFiscalYear('../../tenant')).rejects.toThrow();
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it('reads the close preview by a validated id', async () => {
    await service.getClosePreview(ID);
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/accounting/fiscal-years/${ID}/close-preview`,
      expect.anything(),
    );
    await expect(service.getClosePreview('../x')).rejects.toThrow();
  });

  it('lists a year periods with fiscal_year_id, status only when set', async () => {
    apiGet.mockResolvedValueOnce(page([]));
    await service.listFiscalPeriods({ fiscalYearId: ID, status: null, page: 1, size: 10 });
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/accounting/fiscal-periods?fiscal_year_id=${ID}&page=1&size=10`,
      expect.anything(),
    );
    apiGet.mockResolvedValueOnce(page([]));
    await service.listFiscalPeriods({ fiscalYearId: ID, status: 'OPEN', page: 0, size: 20 });
    expect(apiGet).toHaveBeenLastCalledWith(
      `/api/v1/accounting/fiscal-periods?fiscal_year_id=${ID}&status=OPEN&page=0&size=20`,
      expect.anything(),
    );
  });

  it('reads one period by a validated id', async () => {
    apiGet.mockResolvedValueOnce({});
    await service.getFiscalPeriod(ID);
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/accounting/fiscal-periods/${ID}`,
      expect.anything(),
    );
  });

  it('reads close evidence and maps a 204 (undefined) to null', async () => {
    apiGet.mockImplementationOnce(wire(undefined));
    await expect(service.getCloseEvidence(ID)).resolves.toBeNull();
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/accounting/fiscal-periods/${ID}/close-evidence`,
      expect.anything(),
    );
  });

  it('lists close requests with page and size', async () => {
    apiGet.mockImplementationOnce(wire(page([])));
    await service.listCloseRequests(ID, { page: 2, size: 10 });
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/accounting/fiscal-periods/${ID}/close-requests?page=2&size=10`,
      expect.anything(),
    );
  });

  it('reads the pending request from page 0 size 1', async () => {
    apiGet.mockImplementationOnce(wire(page([request('PENDING')])));
    const pending = await service.getPendingCloseRequest(ID);
    expect(pending).toMatchObject({ status: 'PENDING', requestedBy: USER });
    expect(apiGet).toHaveBeenCalledWith(
      `/api/v1/accounting/fiscal-periods/${ID}/close-requests?page=0&size=1`,
      expect.anything(),
    );
  });

  it('returns null when item 0 is not PENDING, and when there are no items', async () => {
    apiGet.mockImplementationOnce(wire(page([request('WITHDRAWN')])));
    await expect(service.getPendingCloseRequest(ID)).resolves.toBeNull();
    apiGet.mockImplementationOnce(wire(page([])));
    await expect(service.getPendingCloseRequest(ID)).resolves.toBeNull();
  });

  it('reads the switch as on only for the literal true', async () => {
    apiGet.mockImplementationOnce(wire(setting('true')));
    await expect(service.readPeriodCloseSwitch(withSettings)).resolves.toBe('on');
    expect(apiGet).toHaveBeenCalledWith(
      '/api/v1/tenant/settings/require_maker_checker_for_period_close',
      expect.anything(),
    );
    for (const value of ['false', null, 'TRUE']) {
      apiGet.mockImplementationOnce(wire(setting(value)));
      await expect(service.readPeriodCloseSwitch(withSettings)).resolves.toBe('off');
    }
  });

  it('the switch is unknown without settings.view tenant-wide, with no request made', async () => {
    await expect(service.readPeriodCloseSwitch(withoutSettings)).resolves.toBe('unknown');
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('the switch is unknown when the read fails', async () => {
    apiGet.mockRejectedValueOnce(new Error('backend down'));
    await expect(service.readPeriodCloseSwitch(withSettings)).resolves.toBe('unknown');
  });

  it('names the not-found and page-invalid problem codes', () => {
    expect(service.isFiscalNotFound('accounting.fiscal_period_not_found')).toBe(true);
    expect(service.isFiscalNotFound('resource_not_found')).toBe(true);
    expect(service.isFiscalNotFound('accounting.fiscal_period_locked')).toBe(false);
    expect(service.isPageInvalid('accounting.fiscal_calendar_page_invalid')).toBe(true);
    expect(service.isPageInvalid('accounting.history_page_invalid')).toBe(true);
    expect(service.isPageInvalid(null)).toBe(false);
  });
});
