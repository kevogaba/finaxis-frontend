import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import { getCurrentContextProfile } from '@/auth/context-service';
import { can } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { formatInstant } from '@/lib/format';
import { makerLabel } from '@/modules/administration/approvals/components/request-facts';
import { listCountryPacks } from '@/modules/platform-administration/regulatory/pack-service';
import { isInstitutionId } from '@/modules/platform-administration/tenants/institution-id';
import {
  bootstrapStatusLabel,
  countryLabel,
  currencyLabel,
} from '@/modules/platform-administration/tenants/tenant-rules';
import { getTenant } from '@/modules/platform-administration/tenants/tenant-service';

interface TenantOverviewPageProps {
  params: Promise<{ tenantId: string }>;
}

/** The platform workspace shows instants in UTC, labelled (spec §9). */
function utc(iso: string): string {
  const when = formatInstant(iso, 'UTC');
  return `${when.date} · ${when.time}`;
}

/** A stored blank reads as unset, as `null` does: never an empty fact. */
const orDash = (value: string | null) => (value === null || value.trim() === '' ? '—' : value);

/**
 * The pack by its code, named from the country's packs without a status filter so that a retired
 * pack keeps its name. Without `regulatory_pack.view`, or when the read fails, the code stands alone.
 * A draft with no pack reads "Not set"; anything else with none reads "No pack in force".
 */
async function packValue(
  status: string,
  countryCode: string,
  packCode: string | null,
  canReadPacks: boolean,
): Promise<string> {
  if (!packCode) return status === 'DRAFT' ? 'Not set' : 'No pack in force';
  if (!canReadPacks) return packCode;
  const packs = await load(listCountryPacks(countryCode));
  if (!packs.ok) return packCode;
  const pack = packs.value.items.find((item) => item.packCode === packCode);
  return pack ? `${pack.name} (${pack.packCode})` : packCode;
}

export default async function TenantOverviewPage({ params }: TenantOverviewPageProps) {
  const { tenantId } = await params;
  // The layout answers not-found too, but it renders in parallel: refuse before any fetch.
  if (!isInstitutionId(tenantId)) notFound();
  const [tenant, selected] = await Promise.all([
    load(getTenant(tenantId)), // cached: the layout's read
    getCurrentContextProfile(), // cached: the layout's
  ]);
  if (!tenant.ok) return null; // the layout renders the failure

  const record = tenant.value;
  const me = selected.kind === 'resolved' ? selected.profile.user_id : '';
  const canReadPacks = can(
    { permissions: selected.kind === 'resolved' ? selected.profile.permissions : [] },
    'regulatory_pack.view',
  );
  const pack = await packValue(
    record.status,
    record.countryCode,
    record.regulatoryPackCode,
    canReadPacks,
  );
  const items: DescriptionItem[] = [
    { label: 'Display name', value: record.displayName },
    { label: 'Tenant code', value: record.tenantCode },
    // BG-14: returned by the detail since platform #166.
    { label: 'Legal name', value: orDash(record.legalName) },
    { label: 'Registration number', value: orDash(record.registrationNumber) },
    { label: 'Country', value: countryLabel(record.countryCode) },
    { label: 'Regulatory pack', value: pack },
    { label: 'Base currency', value: currencyLabel(record.baseCurrencyCode) },
    { label: 'Timezone', value: record.timezone },
    { label: 'Lifecycle', value: <StatusChip value={record.status} /> },
    {
      label: 'Provisioning',
      value: record.bootstrapStatus ? (
        <StatusChip
          value={record.bootstrapStatus}
          label={bootstrapStatusLabel(record.bootstrapStatus)}
        />
      ) : (
        'Not tracked'
      ),
    },
    // BG-08: who asked, as the platform's checker rule reads it.
    { label: 'Requested by', value: makerLabel(record.requestedBy, me) },
    { label: 'Submitted by', value: makerLabel(record.submittedBy, me) },
    { label: 'Created (UTC)', value: utc(record.createdAt) },
    { label: 'Updated (UTC)', value: utc(record.updatedAt) },
    { label: 'Institution ID', value: <CopyIdButton value={record.id} label="Institution ID" /> },
  ];

  // BG-01: a draft carries a reason only when a checker returned it (every transition overwrites
  // `status_reason`, and creating a draft leaves it null). It stays until the next submission.
  const returned = record.status === 'DRAFT' ? record.statusReason : null;

  return (
    <PageStack>
      {returned && (
        // A long reason wraps inside the alert, never widening the page (Review Focus 5).
        <Alert severity="warning" role="note" sx={{ overflowWrap: 'anywhere' }}>
          <strong>Returned for changes.</strong> {returned}
        </Alert>
      )}
      <SectionCard title="Details">
        <DescriptionList items={items} />
      </SectionCard>
    </PageStack>
  );
}
