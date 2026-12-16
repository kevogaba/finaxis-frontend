import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { toSearchParams } from '@/lib/api/query-string';
import { PlatformAuditTrail } from '@/modules/platform-administration/audit/components/platform-audit-trail';
import { parseInstitutionId } from '@/modules/platform-administration/tenants/institution-id';

export const metadata: Metadata = { title: 'Institution audit' };

interface InstitutionAuditPageProps {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** BG-06: one institution's log, read from the platform (`/platform/tenants/{id}/audit-events`). */
export default async function InstitutionAuditPage({
  params,
  searchParams,
}: InstitutionAuditPageProps) {
  const tenantId = parseInstitutionId((await params).tenantId);
  if (!tenantId) notFound(); // before any read, like the record's other tabs
  return (
    <PlatformAuditTrail
      scope={{ kind: 'institution', tenantId }}
      params={toSearchParams(await searchParams)}
      path={`/platform-admin/tenants/${tenantId}/audit`}
    />
  );
}
