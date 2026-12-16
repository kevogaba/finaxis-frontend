import type { Metadata } from 'next';
import { PageHeader } from '@/components/shell/page-header';
import { toSearchParams } from '@/lib/api/query-string';
import { PlatformAuditTrail } from '@/modules/platform-administration/audit/components/platform-audit-trail';

export const metadata: Metadata = { title: 'Audit' };

interface PlatformAuditPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** BG-06: the platform organisation's own log (accounts and platform settings), read through
 * `/platform/audit-events` with `audit.view` in the platform organisation. */
export default async function PlatformAuditPage({ searchParams }: PlatformAuditPageProps) {
  return (
    <>
      <PageHeader
        eyebrow="Platform administration"
        title="Audit"
        description="What platform administrators did to accounts and platform settings. Each institution's own log is on its record."
      />
      <PlatformAuditTrail
        scope={{ kind: 'platform' }}
        params={toSearchParams(await searchParams)}
        path="/platform-admin/audit"
      />
    </>
  );
}
