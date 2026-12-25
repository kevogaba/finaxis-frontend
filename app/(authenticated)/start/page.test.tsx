import { beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionScopes } from '@/test/permission-scopes';

const { getCurrentContextProfile, readOrganisationAccess } = vi.hoisted(() => ({
  getCurrentContextProfile: vi.fn(),
  readOrganisationAccess: vi.fn(),
}));
vi.mock('@/auth/context-service', () => ({ getCurrentContextProfile }));
vi.mock('@/modules/home/organisations-service', () => ({ readOrganisationAccess }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const { default: StartPage } = await import('./page');

function resolved(permissions: string[], moduleId = 'administration') {
  getCurrentContextProfile.mockResolvedValue({
    kind: 'resolved',
    context: { module: { id: moduleId }, organization: { id: 'organisation-1' }, branch: null },
    profile: { permissions, permission_scopes: permissionScopes(permissions), branches: [] },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  readOrganisationAccess.mockResolvedValue({ platform: null, hasOthers: false });
});

describe('StartPage', () => {
  it('opens the only module', async () => {
    resolved(['user.view']);
    await expect(StartPage()).rejects.toThrow(/^redirect \/admin$/);
  });

  it('shows Home for one module and the platform', async () => {
    resolved(['user.view']);
    readOrganisationAccess.mockResolvedValue({ platform: 'Finaxis Platform', hasOthers: true });
    await expect(StartPage()).rejects.toThrow(/^redirect \/home$/);
  });

  it.each([[['user.view', 'member.view']], [[]]])(
    'shows Home for %j without looking further',
    async (permissions) => {
      resolved(permissions);
      await expect(StartPage()).rejects.toThrow(/^redirect \/home$/);
      expect(readOrganisationAccess).not.toHaveBeenCalled();
    },
  );

  it('opens the platform workspace in the platform context', async () => {
    resolved(['tenant.view'], 'platform-administration');
    await expect(StartPage()).rejects.toThrow(/^redirect \/platform-admin$/);
  });

  it('leaves an unresolved context to the layout', async () => {
    getCurrentContextProfile.mockResolvedValue({ kind: 'unauthenticated' });
    await expect(StartPage()).resolves.toBeNull();
  });
});
