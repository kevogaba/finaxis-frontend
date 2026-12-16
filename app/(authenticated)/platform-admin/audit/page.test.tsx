import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

vi.mock('@/modules/platform-administration/audit/components/platform-audit-trail', () => ({
  PlatformAuditTrail: () => null,
}));

const { default: PlatformAuditPage } = await import('./page');

describe('PlatformAuditPage', () => {
  it("hands the trail the platform's own scope, its path and the URL's state", async () => {
    const element = (await PlatformAuditPage({
      searchParams: Promise.resolve({ outcome: 'DENIED' }),
    })) as ReactElement<{
      children: ReactElement<{ scope: unknown; path: string; params: URLSearchParams }>[];
    }>;
    const trail = element.props.children[1];
    expect(trail?.props.scope).toEqual({ kind: 'platform' });
    expect(trail?.props.path).toBe('/platform-admin/audit');
    expect(trail?.props.params.get('outcome')).toBe('DENIED');
  });
});
