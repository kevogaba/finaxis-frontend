import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement } from 'react';

const PLATFORM = 'abcdef01-2345-4678-89ab-cdef01234567';
const INSTITUTION = '16000000-0000-4000-8000-00000000000a';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/config/env.server', () => ({ serverEnv: { PLATFORM_ORGANISATION_ID: PLATFORM } }));
vi.mock('@/modules/platform-administration/audit/components/platform-audit-trail', () => ({
  PlatformAuditTrail: () => null,
}));

const { default: InstitutionAuditPage } = await import('./page');

const show = (tenantId: string, query: Record<string, string> = {}) =>
  InstitutionAuditPage({
    params: Promise.resolve({ tenantId }),
    searchParams: Promise.resolve(query),
  });

describe('InstitutionAuditPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['the platform organisation', PLATFORM],
    ['a malformed id', 'pwani-fishermen'],
    ['a path-like id', '../x'],
  ])('answers not-found for %s', async (_label, tenantId) => {
    await expect(show(tenantId)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it("hands the trail the institution's lower-case id, its path and the URL's state", async () => {
    const element = (await show(INSTITUTION.toUpperCase(), { page: '2' })) as ReactElement<{
      scope: unknown;
      params: URLSearchParams;
      path: string;
    }>;
    expect(isValidElement(element)).toBe(true);
    expect(element.props.scope).toEqual({ kind: 'institution', tenantId: INSTITUTION });
    expect(element.props.path).toBe(`/platform-admin/tenants/${INSTITUTION}/audit`);
    expect(element.props.params.get('page')).toBe('2');
  });
});
