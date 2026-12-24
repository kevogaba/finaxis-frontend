import { beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionHolder } from '@/auth/permissions';
import { permissionScopes } from '@/test/permission-scopes';

const { apiGet, listGlAccounts, getRegulatoryProfile } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  listGlAccounts: vi.fn(),
  getRegulatoryProfile: vi.fn(),
}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));
vi.mock('@/lib/api/load', () => ({
  load: async (promise: Promise<unknown>) => {
    try {
      return { ok: true, value: await promise };
    } catch {
      return { ok: false, problem: { code: null } };
    }
  },
}));
vi.mock('../chart/chart-service', () => ({ listGlAccounts }));
vi.mock('@/modules/administration/regulatory-profile/profile-service', () => ({
  getRegulatoryProfile,
}));

const service = await import('./template-service');
const contract = await import('./template-contract');
const ID = '0c000000-0000-4000-8000-000000000001';
const holder = (codes: string[]) =>
  permissionHolder({
    permissions: codes,
    permission_scopes: permissionScopes(codes),
  });
const paths = () => apiGet.mock.calls.map(([path]) => String(path));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('template service', () => {
  it('names the language and the page of a preview', async () => {
    apiGet.mockResolvedValue({});
    await service.listTemplateAccounts(ID, { page: 1, size: 50, language: 'sw' });
    expect(paths()).toEqual([
      `/api/v1/accounting/chart-templates/${ID}/accounts?page=1&size=50&language_code=sw`,
    ]);
  });

  it('refuses a malformed id before any request', async () => {
    await expect(
      service.listTemplateAccounts('../x', { page: 0, size: 20, language: 'en' }),
    ).rejects.toThrow();
    await expect(service.getAdoption('../x')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('reads what stands in the way of a request, one row each', async () => {
    apiGet.mockResolvedValueOnce({ items: [{ id: 'p' }] }).mockResolvedValueOnce({ items: [] });
    listGlAccounts.mockResolvedValue({ items: [{ id: 'x' }], nextCursor: null });
    expect(await service.readRequestState()).toEqual({
      pending: { id: 'p' },
      approved: null,
      chartStarted: true,
    });
    expect(paths().map((path) => path.split('?')[1])).toEqual([
      'page=0&size=1&status=PENDING_APPROVAL',
      'page=0&size=1&status=APPROVED',
    ]);
  });

  it("takes the languages from the pack, and English alone when they can't be read", async () => {
    getRegulatoryProfile.mockResolvedValue({
      supportedLanguages: ['en', 'sw'],
      defaultLanguage: 'sw',
    });
    const reader = holder(['regulatory_policy.view']);
    expect(await service.templateLanguages(reader)).toEqual({
      codes: ['en', 'sw'],
      defaultCode: 'sw',
      complete: true,
    });
    getRegulatoryProfile.mockRejectedValue(new Error('down'));
    const english = { codes: ['en'], defaultCode: 'en', complete: false };
    expect(await service.templateLanguages(reader)).toEqual(english);
    getRegulatoryProfile.mockClear();
    expect(await service.templateLanguages(holder([]))).toEqual(english);
    expect(getRegulatoryProfile).not.toHaveBeenCalled();
  });
});

describe('template contract', () => {
  it('reads a template account, its name and its lines', () => {
    expect(
      contract.templateAccountSchema.parse({
        account_code: '100010',
        parent_code: null,
        account_class: 'ASSET',
        usage: 'POSTABLE',
        is_contra_account: false,
        manual_posting_allowed: true,
        is_monetary: true,
        control_subledger_kind: null,
        designation: null,
        balance_watch: null,
        names: { sw: 'Fedha taslimu' },
        classifications: { CASH_FLOW: { CASH_FLOW: 'CF_CASH' } },
        sort_order: 10,
      }),
    ).toMatchObject({
      code: '100010',
      parentCode: null,
      names: { sw: 'Fedha taslimu' },
      lines: [{ scheme: 'CASH_FLOW', lineCode: 'CF_CASH' }],
    });
  });
});
