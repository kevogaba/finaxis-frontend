import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGet, getGlobalUser } = vi.hoisted(() => ({ apiGet: vi.fn(), getGlobalUser: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/tenant-api', () => ({ apiGet }));
vi.mock('@/modules/platform-administration/users/global-user-service', () => ({ getGlobalUser }));

const {
  getPlatformAuditEvent,
  listInstitutionAuditEvents,
  listPlatformAuditEvents,
  resolvePlatformUserNames,
} = await import('./audit-service');

const TENANT = '99999999-9999-4999-8999-999999999999';
const EVENT = '11111111-1111-4111-8111-111111111111';
const PAGING = { page: 0, size: 20 };

describe('platform audit service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiGet.mockResolvedValue({ items: [] });
  });

  it("reads the platform's own log with the search filters", async () => {
    await listPlatformAuditEvents({ ...PAGING, outcome: 'DENIED', minSeverity: 'HIGH' });
    expect(apiGet.mock.calls[0]?.[0]).toBe(
      '/api/v1/platform/audit-events?outcome=DENIED&min_severity=HIGH&page=0&size=20',
    );
  });

  it("reads one institution's log, lower-casing its id", async () => {
    await listInstitutionAuditEvents(TENANT.toUpperCase(), PAGING);
    expect(apiGet.mock.calls[0]?.[0]).toBe(
      `/api/v1/platform/tenants/${TENANT}/audit-events?page=0&size=20`,
    );
  });

  it('rejects a malformed id instead of throwing past load()', async () => {
    await expect(listInstitutionAuditEvents('nope', PAGING)).rejects.toThrow();
    await expect(getPlatformAuditEvent('nope')).rejects.toThrow();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('reads one platform row by id', async () => {
    await getPlatformAuditEvent(EVENT);
    expect(apiGet.mock.calls[0]?.[0]).toBe(`/api/v1/platform/audit-events/${EVENT}`);
  });

  it('names people from the account directory, and leaves an unreadable one out', async () => {
    getGlobalUser.mockImplementation((id: string) =>
      id === 'a' ? Promise.resolve({ displayName: 'Alice' }) : Promise.reject(new Error('403')),
    );
    const names = await resolvePlatformUserNames(['a', 'b', 'a']);
    expect([...names]).toEqual([['a', 'Alice']]);
    expect(getGlobalUser).toHaveBeenCalledTimes(2);
  });
});
