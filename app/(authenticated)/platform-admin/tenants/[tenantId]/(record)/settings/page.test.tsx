import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { renderWithProviders } from '@/test/test-utils';

const T = '17000000-0000-4000-8000-0000000000ac';

const { getCurrentContextProfile, getTenant, listPlatformSettings } = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  getTenant: vi.fn(),
  listPlatformSettings: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/config/env.server', () => ({
  serverEnv: { PLATFORM_ORGANISATION_ID: '00000000-0000-0000-0000-000000000000' },
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: (...args: unknown[]) => getCurrentContextProfile(...args) as unknown,
}));
vi.mock('@/modules/platform-administration/tenants/tenant-service', () => ({
  getTenant: (...args: unknown[]) => getTenant(...args) as unknown,
  listPlatformSettings: (...args: unknown[]) => listPlatformSettings(...args) as unknown,
}));
vi.mock('@/modules/platform-administration/tenants/platform-setting-actions', () => ({
  updatePlatformSetting: vi.fn(),
  resetPlatformSetting: vi.fn(),
}));

const { default: SettingsTab } = await import('./page');

const retention = (overrides: Record<string, unknown> = {}) => ({
  key: 'audit_retention_days',
  value: null,
  redacted: false,
  valueType: 'INT',
  isDefault: true,
  label: 'Audit retention (days)',
  description: 'How many days audit events are kept.',
  group: 'Audit',
  ...overrides,
});
const page = (items: unknown[]) => ({ items, page: { hasNext: false } });

function setup({
  permissions = ['tenant_setting.manage_platform'],
  status = 'ACTIVE',
  items = [retention()],
}: { permissions?: string[]; status?: string; items?: unknown[] } = {}) {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    profile: { user_id: 'u', permissions },
    context: { organization: { id: '00000000-0000-0000-0000-000000000000', name: 'Platform' } },
  });
  getTenant.mockResolvedValue({ id: T, displayName: 'Acme SACCO', status });
  listPlatformSettings.mockResolvedValue(page(items));
}

async function show(tenantId = T) {
  renderWithProviders(await SettingsTab({ params: Promise.resolve({ tenantId }) }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('institution Settings tab', () => {
  it('shows "Not set" for an unset period, with Edit and no Reset', async () => {
    setup();
    await show();

    expect(screen.getByRole('region', { name: 'Audit' })).toBeInTheDocument();
    const row = screen.getByRole('group', { name: 'Audit retention (days)' });
    expect(row).toHaveTextContent('Not set');
    expect(row).toHaveTextContent('never sooner than 2555 days (7 years)');
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reset to default' })).toBeNull();
    expect(listPlatformSettings).toHaveBeenCalledWith(T);
  });

  it('shows a stored period in days, with Reset to default', async () => {
    setup({ items: [retention({ value: '3000', isDefault: false })] });
    await show();

    expect(screen.getByRole('group', { name: 'Audit retention (days)' })).toHaveTextContent(
      '3000 days',
    );
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeInTheDocument();
  });

  it('offers no change for an institution that is not active', async () => {
    setup({ status: 'SUSPENDED' });
    await show();

    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(
      screen.getByText(/Settings can be changed only for an active institution\./),
    ).toBeInTheDocument();
  });

  it('is forbidden without tenant_setting.manage_platform, with no backend call', async () => {
    setup({ permissions: ['tenant.view', 'user.view'] });
    await show();

    expect(screen.getByText("You don't have permission")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(listPlatformSettings).not.toHaveBeenCalled();
    expect(getTenant).not.toHaveBeenCalled();
  });

  it('shows a failed read as an error, never as an unset value', async () => {
    setup();
    listPlatformSettings.mockRejectedValue(new BackendApiError(500, { code: 'internal_error' }));
    await show();

    // The error state's own alert, in the Settings card.
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Settings' })).toContainElement(
      screen.getByRole('alert'),
    );
    expect(screen.queryByText('Not set')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('is not found for the reserved platform organisation, before any read', async () => {
    setup();
    await expect(show('00000000-0000-0000-0000-000000000000')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(listPlatformSettings).not.toHaveBeenCalled();
  });
});
