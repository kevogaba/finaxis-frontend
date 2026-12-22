import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';

// Lettered, so its upper-case form differs from it.
const PLATFORM = 'abcdef01-2345-4678-89ab-cdef01234567';
const INSTITUTION = '17000000-0000-4000-8000-0000000000ac';

const { getCurrentContextProfile, getTenant } = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  getTenant: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  usePathname: () => `/platform-admin/tenants/${INSTITUTION}`,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/config/env.server', () => ({ serverEnv: { PLATFORM_ORGANISATION_ID: PLATFORM } }));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: (...args: unknown[]) => getCurrentContextProfile(...args) as unknown,
}));
vi.mock('@/modules/platform-administration/tenants/tenant-service', () => ({
  getTenant: (...args: unknown[]) => getTenant(...args) as unknown,
}));
// The hero's dialogs import the Server Actions; nothing here submits one.
vi.mock('@/modules/platform-administration/tenants/tenant-actions', () => ({
  approveTenant: vi.fn(),
  deprovisionTenant: vi.fn(),
  reactivateTenant: vi.fn(),
  rejectTenant: vi.fn(),
  returnTenant: vi.fn(),
  submitTenant: vi.fn(),
  suspendTenant: vi.fn(),
}));

const { default: TenantRecordLayout } = await import('./layout');

const ME = '17000000-0000-4000-8000-0000000000ef';

async function show(permissions: string[]) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { permissions, user_id: ME },
    context: { organization: { id: PLATFORM, name: 'Platform' }, branch: null },
  });
  renderWithProviders(
    await TenantRecordLayout({
      children: <p>Tab body</p>,
      params: Promise.resolve({ tenantId: INSTITUTION }),
    }),
  );
}

const tabNames = () =>
  within(screen.getByRole('navigation', { name: 'Acme SACCO sections' }))
    .getAllByRole('tab')
    .map((tab) => tab.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  getTenant.mockResolvedValue({
    id: INSTITUTION,
    tenantCode: 'acme',
    displayName: 'Acme SACCO',
    countryCode: 'KE',
    status: 'ACTIVE',
    requestedBy: null,
    submittedBy: null,
  });
});

describe('TenantRecordLayout: the tabs', () => {
  it('adds Branches and Users after Provisioning, each linking to its route', async () => {
    await show(['tenant.view', 'branch.view', 'user.view']);

    expect(tabNames()).toEqual(['Overview', 'Provisioning', 'Branches', 'Users']);
    expect(screen.getByRole('tab', { name: 'Branches' })).toHaveAttribute(
      'href',
      `/platform-admin/tenants/${INSTITUTION}/branches`,
    );
    expect(screen.getByRole('tab', { name: 'Users' })).toHaveAttribute(
      'href',
      `/platform-admin/tenants/${INSTITUTION}/users`,
    );
  });

  it.each([
    [
      ['tenant.view', 'user.view'],
      ['Overview', 'Provisioning', 'Users'],
    ],
    [
      ['tenant.view', 'branch.view'],
      ['Overview', 'Provisioning', 'Branches'],
    ],
    [['tenant.view'], ['Overview', 'Provisioning']],
  ])('offers a tab only with its view code: %j', async (permissions, tabs) => {
    await show(permissions);

    expect(tabNames()).toEqual(tabs);
  });
});

describe('TenantRecordLayout: the Regulatory pack tab', () => {
  it('shows Regulatory pack with regulatory_pack.view, linking to its route', async () => {
    await show(['tenant.view', 'regulatory_pack.view']);

    expect(tabNames()).toEqual(['Overview', 'Provisioning', 'Regulatory pack']);
    expect(screen.getByRole('tab', { name: 'Regulatory pack' })).toHaveAttribute(
      'href',
      `/platform-admin/tenants/${INSTITUTION}/regulatory-pack`,
    );
  });

  it('hides it without the view code', async () => {
    await show(['tenant.view']);

    expect(tabNames()).not.toContain('Regulatory pack');
  });
});

describe('TenantRecordLayout: the Settings tab', () => {
  it('shows Settings last with tenant_setting.manage_platform, and hides it without', async () => {
    await show(['tenant.view', 'tenant_setting.manage_platform']);
    expect(tabNames()).toEqual(['Overview', 'Provisioning', 'Settings']);
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute(
      'href',
      `/platform-admin/tenants/${INSTITUTION}/settings`,
    );
  });

  it('hides Settings from a holder of the tenant and user views alone', async () => {
    await show(['tenant.view', 'branch.view', 'user.view']);
    expect(tabNames()).not.toContain('Settings');
  });
});

describe('TenantRecordLayout: the hero', () => {
  it('writes the subtitle as the tenant code, then the country as the Overview does', async () => {
    await show(['tenant.view']);

    expect(screen.getByText('acme · KE · Kenya')).toBeInTheDocument();
  });
});

// BG-08 (TenantCheckerRule): the request's own makers never decide it, whatever any switch says.
describe('TenantRecordLayout: maker-checker', () => {
  const CAPTION =
    'You requested or submitted this institution, so another platform administrator must decide it.';
  const DECIDER = ['tenant.view', 'tenant.approve', 'tenant.reject'];
  const pending = (makers: Record<string, unknown>) => {
    getTenant.mockResolvedValue({
      id: INSTITUTION,
      tenantCode: 'acme',
      displayName: 'Acme SACCO',
      countryCode: 'KE',
      status: 'PENDING_APPROVAL',
      requestedBy: null,
      submittedBy: null,
      ...makers,
    });
  };

  it.each([
    ['its requester', { requestedBy: { id: ME, displayName: 'Jane' } }],
    ['its submitter', { submittedBy: { id: ME.toUpperCase(), displayName: null } }],
  ])(
    'disables Approve, Return for changes and Reject for %s, with the reason',
    async (_case, makers) => {
      pending(makers);
      await show(DECIDER);

      for (const name of ['Approve', 'Return for changes', 'Reject']) {
        const button = screen.getByRole('button', { name });
        expect(button).toBeDisabled();
        expect(button).toHaveAccessibleDescription(CAPTION);
      }
    },
  );

  it('offers all three to another platform administrator', async () => {
    pending({ requestedBy: { id: INSTITUTION, displayName: 'Other' } });
    await show(DECIDER);

    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Return for changes' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled();
    expect(screen.queryByText(CAPTION)).toBeNull();
  });
});

// A draft with no regulatory pack cannot be submitted: the hero says why, with the button disabled.
describe('TenantRecordLayout: the regulatory pack gate', () => {
  const CAPTION = 'Add a regulatory pack before submitting.';
  const SUBMITTER = ['tenant.view', 'tenant.submit_for_approval', 'tenant.update_draft'];
  const draft = (regulatoryPackCode: string | null) => {
    getTenant.mockResolvedValue({
      id: INSTITUTION,
      tenantCode: 'acme',
      displayName: 'Acme SACCO',
      countryCode: 'KE',
      status: 'DRAFT',
      regulatoryPackCode,
      requestedBy: null,
      submittedBy: null,
    });
  };

  it('disables Submit with the reason on a draft with no pack', async () => {
    draft(null);
    await show(SUBMITTER);

    const button = screen.getByRole('button', { name: 'Submit for approval' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(CAPTION);
  });

  it('enables Submit on a draft with a pack', async () => {
    draft('KE-SASRA-NWDT');
    await show(SUBMITTER);

    expect(screen.getByRole('button', { name: 'Submit for approval' })).toBeEnabled();
    expect(screen.queryByText(CAPTION)).toBeNull();
  });
});
