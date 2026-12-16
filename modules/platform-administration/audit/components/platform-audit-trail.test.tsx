import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { BackendApiError } from '@/auth/backend-api';
import { renderWithProviders } from '@/test/test-utils';

const { getPlatformAuditEvent, listPlatformAuditEvents } = vi.hoisted(() => ({
  getPlatformAuditEvent: vi.fn(),
  listPlatformAuditEvents: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    usePathname: () => '/platform-admin/audit',
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
    useSearchParams: () => new URLSearchParams(),
  };
});
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => Promise.resolve({ kind: 'redirect-to-context-selection' }),
}));
vi.mock('../audit-service', () => ({
  getPlatformAuditEvent: (...args: unknown[]) => getPlatformAuditEvent(...args) as unknown,
  listPlatformAuditEvents: (...args: unknown[]) => listPlatformAuditEvents(...args) as unknown,
  listInstitutionAuditEvents: vi.fn(),
  resolvePlatformUserNames: () => Promise.resolve(new Map()),
}));

const { PlatformAuditTrail } = await import('./platform-audit-trail');

const EVENT_ID = '30000000-0000-4000-8000-000000000001';
const EVENT = {
  id: EVENT_ID,
  occurredAt: '2026-11-11T09:20:00Z',
  action: 'user_account.suspend',
  outcome: 'SUCCESS',
  severity: 'HIGH',
  actorUserId: null,
  subjectUserId: null,
  entityType: 'USER_ACCOUNT',
  entityId: null,
  branchId: null,
  reason: null,
  requestId: null,
  correlationId: null,
};

describe('PlatformAuditTrail: opening an event', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    listPlatformAuditEvents.mockResolvedValue({
      items: [EVENT],
      page: {
        number: 0,
        size: 20,
        totalItems: 1,
        totalPages: 1,
        hasNext: false,
        hasPrevious: false,
      },
    });
  });

  it('says so, and keeps the list, when the event detail cannot be read', async () => {
    getPlatformAuditEvent.mockRejectedValue(new BackendApiError(404, { code: 'not_found' }));
    renderWithProviders(
      await PlatformAuditTrail({
        scope: { kind: 'platform' },
        params: new URLSearchParams({ event: EVENT_ID }),
        path: '/platform-admin/audit',
      }),
    );

    expect(screen.getByRole('table', { name: 'Audit events' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
