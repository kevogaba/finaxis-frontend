import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import GavelOutlined from '@mui/icons-material/GavelOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { StatusChip } from '@/components/data-display/status-chip';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { countryLabel } from '@/modules/platform-administration/tenants/tenant-rules';
import { isPackId } from '@/modules/platform-administration/regulatory/pack-query';
import {
  PACK_STATUS_LABELS,
  proposal,
} from '@/modules/platform-administration/regulatory/pack-rules';
import {
  getRegulatoryPack,
  listPackVersions,
} from '@/modules/platform-administration/regulatory/pack-service';
import { packPath } from '@/modules/platform-administration/regulatory/reference-data-query';

const EYEBROW = 'Platform administration · Regulatory pack';

interface PackRecordLayoutProps {
  children: ReactNode;
  params: Promise<{ packId: string }>;
}

/** A regulatory pack's header and tabs: its versions, its chart templates and its reporting lines. */
export default async function PackRecordLayout({ children, params }: PackRecordLayoutProps) {
  const { packId } = await params;
  if (!isPackId(packId)) notFound(); // before any read

  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const plainHeader = <PageHeader eyebrow={EYEBROW} title="Regulatory pack" />;
  if (!canTenantWide(holder, 'regulatory_pack.view')) {
    return (
      <>
        {plainHeader}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [pack, newest] = await Promise.all([
    load(getRegulatoryPack(packId)),
    load(listPackVersions(packId, { page: 0, size: 1 })),
  ]);
  if (!pack.ok) {
    return (
      <>
        {plainHeader}
        <Paper>
          {pack.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={pack.problem} />
          )}
        </Paper>
      </>
    );
  }

  // The newest version is the open one when a version is in preparation (one at a time, the highest number).
  const newestItem = newest.ok ? (newest.value.items[0] ?? null) : null;
  const propose = proposal({
    packStatus: pack.value.status,
    canPropose: canAllTenantWide(holder, withViews(['regulatory_pack.propose'])),
    openVersion:
      newestItem?.status === 'DRAFT' || newestItem?.status === 'PENDING_APPROVAL'
        ? newestItem
        : null,
  });
  const base = packPath(packId);

  return (
    <>
      <RecordHero
        back={{ href: '/platform-admin/regulatory-packs', label: 'Back to regulatory packs' }}
        avatar={{ kind: 'icon', icon: <GavelOutlined /> }}
        eyebrow={EYEBROW}
        title={pack.value.name}
        subtitle={`${pack.value.packCode} · ${countryLabel(pack.value.marketCode)}`}
        status={
          <StatusChip value={pack.value.status} label={PACK_STATUS_LABELS[pack.value.status]} />
        }
        actions={
          propose.open ? (
            <HeaderActions
              subject={pack.value.name}
              primary={{
                id: 'propose',
                label: 'Propose a version',
                href: `${base}/versions/new`,
              }}
            />
          ) : undefined
        }
        note={propose.note ?? undefined}
      />
      <RecordTabs
        label={`${pack.value.name} sections`}
        tabs={[
          { href: base, label: 'Versions' },
          { href: `${base}/templates`, label: 'Chart templates' },
          { href: `${base}/statement-lines`, label: 'Reporting lines' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
