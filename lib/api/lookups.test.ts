import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';

const apiGet = vi.fn();
const getCurrentContextProfile = vi.fn();
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));
const known = new Map<string, string>();
vi.mock('./people', () => ({ knownPeople: () => known }));
vi.mock('./tenant-api', () => ({ apiGet: (...args: unknown[]) => apiGet(...args) as unknown }));

const {
  getBranchIndex,
  getOrganisationCountry,
  getOrganisationTimeZone,
  getRoleIndex,
  getRoleIndexScan,
  resolveUserNames,
  ROLE_INDEX_CEILING,
} = await import('./lookups');

/** Parses `raw` with whatever schema the call site passes, so a schema miss rejects like the real `apiGet`. */
const wire =
  (raw: unknown) =>
  (_path: string, schema: z.ZodType): Promise<unknown> =>
    Promise.resolve().then(() => schema.parse(raw));

/** `pageMetadataSchema` requires all six fields; `total_items`/`total_pages` are filler here. */
const envelope = (number: number, hasNext: boolean) => ({
  number,
  size: 100,
  total_items: 0,
  total_pages: 0,
  has_next: hasNext,
  has_previous: number > 0,
});

beforeEach(() => {
  known.clear();
  getCurrentContextProfile.mockReset();
  getCurrentContextProfile.mockResolvedValue({ kind: 'none' });
  apiGet.mockReset();
});

describe('lookups', () => {
  it('resolves each distinct user id once and skips unresolvable ones', async () => {
    apiGet.mockImplementation((path: string, schema: z.ZodType) =>
      path.endsWith('/u1')
        ? wire({ id: 'u1', display_name: 'Jane', email: 'j@x' })(path, schema)
        : Promise.reject(new BackendApiError(404)),
    );

    const names = await resolveUserNames(['u1', 'u1', 'u2']);

    expect(names.get('u1')).toBe('Jane');
    expect(names.has('u2')).toBe(false);
    expect(apiGet.mock.calls.filter(([path]) => String(path).endsWith('/u1'))).toHaveLength(1);
    expect(apiGet).toHaveBeenCalledWith('/api/v1/tenant/users/u1', expect.anything());
  });

  it('reads nobody the record has named already', async () => {
    known.set('u1', 'Jane');
    expect(await resolveUserNames(['u1'])).toEqual(new Map([['u1', 'Jane']]));
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('pages through branches until the last page', async () => {
    apiGet
      .mockImplementationOnce(
        wire({
          items: [
            {
              id: 'b1',
              branch_name: 'Head Office',
              branch_code: 'HQ',
              parent_branch_id: null,
              status: 'ACTIVE',
            },
          ],
          page: envelope(0, true),
        }),
      )
      .mockImplementationOnce(
        wire({
          items: [
            {
              id: 'b2',
              branch_name: 'Westlands',
              branch_code: 'WST',
              parent_branch_id: 'b1',
              status: 'CLOSED',
            },
          ],
          page: envelope(1, false),
        }),
      );

    const index = await getBranchIndex();

    // The parent and status feed the edit form's parent picker (BG-09's branch items, BG-13).
    expect(index.get('b1')).toEqual({
      name: 'Head Office',
      code: 'HQ',
      parentId: null,
      status: 'ACTIVE',
    });
    expect(index.get('b2')).toEqual({
      name: 'Westlands',
      code: 'WST',
      parentId: 'b1',
      status: 'CLOSED',
    });
    expect(apiGet).toHaveBeenCalledTimes(2);
    expect(apiGet).toHaveBeenNthCalledWith(
      1,
      '/api/v1/branches?page=0&size=100&sort_by=branchName&sort_dir=ASC',
      expect.anything(),
    );
    expect(apiGet).toHaveBeenNthCalledWith(
      2,
      '/api/v1/branches?page=1&size=100&sort_by=branchName&sort_dir=ASC',
      expect.anything(),
    );
  });

  it('keeps the names when a branch item lacks its parent or status', async () => {
    apiGet.mockImplementationOnce(
      wire({
        items: [{ id: 'b1', branch_name: 'Head Office', branch_code: 'HQ' }],
        page: envelope(0, false),
      }),
    );

    // Only the parent picker reads them: a drift there never blanks a name.
    expect((await getBranchIndex()).get('b1')).toEqual({
      name: 'Head Office',
      code: 'HQ',
      parentId: null,
      status: null,
    });
  });

  it('stops at the 5-page ceiling', async () => {
    apiGet.mockImplementation((path: string, schema: z.ZodType) =>
      wire({ items: [], page: envelope(0, true) })(path, schema),
    );

    await getBranchIndex();

    expect(apiGet).toHaveBeenCalledTimes(5);
    expect(apiGet).toHaveBeenNthCalledWith(
      5,
      '/api/v1/branches?page=4&size=100&sort_by=branchName&sort_dir=ASC',
      expect.anything(),
    );
  });

  it('falls back to UTC when the organisation timezone is unreadable', async () => {
    apiGet.mockRejectedValueOnce(new BackendApiError(403));
    await expect(getOrganisationTimeZone()).resolves.toBe('UTC');
  });

  it('falls back to UTC when the backend returns a zone Intl cannot format', async () => {
    apiGet.mockImplementationOnce(wire({ timezone: 'Mars/Olympus' }));
    await expect(getOrganisationTimeZone()).resolves.toBe('UTC');
  });

  it('resolves the organisation timezone on the happy path', async () => {
    apiGet.mockImplementationOnce(wire({ timezone: 'Africa/Nairobi' }));
    await expect(getOrganisationTimeZone()).resolves.toBe('Africa/Nairobi');
    expect(apiGet).toHaveBeenCalledWith('/api/v1/tenant', expect.anything());
  });

  it("resolves the organisation's country, and none when it can't be read", async () => {
    apiGet.mockImplementationOnce(wire({ timezone: 'Africa/Nairobi', country_code: 'KE' }));
    await expect(getOrganisationCountry()).resolves.toBe('KE');
    apiGet.mockRejectedValueOnce(new BackendApiError(403));
    await expect(getOrganisationCountry()).resolves.toBe('');
  });

  it('reads the country from the profile, which needs no permission', async () => {
    getCurrentContextProfile.mockResolvedValueOnce({
      kind: 'resolved',
      profile: { organisation: { country_code: 'TZ' } },
    });
    await expect(getOrganisationCountry()).resolves.toBe('TZ');
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('indexes roles by id across pages, sorted by name, keeping an unknown status', async () => {
    apiGet
      .mockImplementationOnce(
        wire({
          items: [
            {
              id: 'r1',
              role_code: 'TELLER',
              role_name: 'Teller',
              system_role: false,
              status: 'ACTIVE',
            },
          ],
          page: envelope(0, true),
        }),
      )
      .mockImplementationOnce(
        wire({
          items: [
            {
              id: 'r2',
              role_code: 'TENANT_ADMIN',
              role_name: 'Tenant admin',
              system_role: true,
              status: 'RETIRED',
            },
          ],
          page: envelope(1, false),
        }),
      );

    const index = await getRoleIndex();

    expect(index.get('r1')).toEqual({
      name: 'Teller',
      code: 'TELLER',
      status: 'ACTIVE',
      systemRole: false,
    });
    // A lookup never blanks every name over one status it doesn't know.
    expect(index.get('r2')).toEqual({
      name: 'Tenant admin',
      code: 'TENANT_ADMIN',
      status: 'RETIRED',
      systemRole: true,
    });
    expect(apiGet).toHaveBeenCalledTimes(2);
    expect(apiGet).toHaveBeenNthCalledWith(
      1,
      '/api/v1/tenant/roles?page=0&size=100&sort_by=roleName&sort_dir=ASC',
      expect.anything(),
    );
  });

  it('leaves the role index empty without role.view', async () => {
    apiGet.mockRejectedValueOnce(new BackendApiError(403));
    await expect(getRoleIndex()).resolves.toEqual(new Map());
  });

  it('leaves the role index empty when a later page fails', async () => {
    apiGet
      .mockImplementationOnce(
        wire({
          items: [
            {
              id: 'r1',
              role_code: 'TELLER',
              role_name: 'Teller',
              system_role: false,
              status: 'ACTIVE',
            },
          ],
          page: envelope(0, true),
        }),
      )
      .mockRejectedValueOnce(new BackendApiError(503));

    await expect(getRoleIndex()).resolves.toEqual(new Map());
    // Page 1 was read: the failure came after page 0 had filled the index.
    expect(apiGet).toHaveBeenCalledTimes(2);
  });

  describe('the role index scan', () => {
    /** One full page of 100 roles, ids `r<n>`, as the backend would answer page `number`. */
    const rolePage = (number: number, hasNext: boolean) =>
      wire({
        items: Array.from({ length: 100 }, (_unused, i) => {
          const n = number * 100 + i;
          return {
            id: `r${n}`,
            role_code: `ROLE_${n}`,
            role_name: `Role ${n}`,
            system_role: false,
            status: 'ACTIVE',
          };
        }),
        page: envelope(number, hasNext),
      });

    it('caps the scan at 500 roles', () => {
      expect(ROLE_INDEX_CEILING).toBe(500);
    });

    it('says it was truncated when the last page it may read still has more', async () => {
      for (let page = 0; page < 5; page += 1) apiGet.mockImplementationOnce(rolePage(page, true));

      const scan = await getRoleIndexScan();

      expect(scan.truncated).toBe(true);
      expect(scan.index.size).toBe(500);
      expect(apiGet).toHaveBeenCalledTimes(5); // never a sixth read
      expect(scan.index.get('r499')).toMatchObject({ name: 'Role 499' });
    });

    it('is not truncated when the fifth page is the last one (exactly 500 roles)', async () => {
      for (let page = 0; page < 4; page += 1) apiGet.mockImplementationOnce(rolePage(page, true));
      apiGet.mockImplementationOnce(rolePage(4, false));

      const scan = await getRoleIndexScan();

      expect(scan.truncated).toBe(false);
      expect(scan.index.size).toBe(500);
    });

    it('is not truncated when the catalogue ends early', async () => {
      apiGet.mockImplementationOnce(rolePage(0, true)).mockImplementationOnce(rolePage(1, false));

      const scan = await getRoleIndexScan();

      expect(scan.truncated).toBe(false);
      expect(scan.index.size).toBe(200);
      expect(apiGet).toHaveBeenCalledTimes(2);
    });

    it('answers the empty index, not truncated, when any page fails (never partial)', async () => {
      apiGet
        .mockImplementationOnce(rolePage(0, true))
        .mockImplementationOnce(rolePage(1, true))
        .mockRejectedValueOnce(new BackendApiError(503));

      const scan = await getRoleIndexScan();

      expect(scan.index.size).toBe(0);
      expect(scan.truncated).toBe(false);
    });

    it('answers the empty index, not truncated, without role.view', async () => {
      apiGet.mockRejectedValueOnce(new BackendApiError(403));

      const scan = await getRoleIndexScan();

      expect(scan.index.size).toBe(0);
      expect(scan.truncated).toBe(false);
    });

    it('serves getRoleIndex from the same scan', async () => {
      for (let page = 0; page < 5; page += 1) apiGet.mockImplementationOnce(rolePage(page, true));

      const index = await getRoleIndex();

      expect(index.size).toBe(500);
      expect(index.get('r0')).toMatchObject({ name: 'Role 0', code: 'ROLE_0' });
    });
  });
});
