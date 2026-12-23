import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import GavelOutlined from '@mui/icons-material/GavelOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { DescriptionList } from '@/components/data-display/description-list';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { HeaderActions } from '@/components/data-display/header-actions';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { countryLabel } from '@/modules/platform-administration/tenants/tenant-rules';
import { PackVersionTable } from '@/modules/platform-administration/regulatory/components/pack-version-table';
import {
  getRegulatoryPack,
  listPackVersions,
} from '@/modules/platform-administration/regulatory/pack-service';
import { PACK_VERSION_STATUSES } from '@/modules/platform-administration/regulatory/pack-contract';
import {
  PACK_STATUS_LABELS,
  PACK_VERSION_STATUS_LABELS,
  proposal,
} from '@/modules/platform-administration/regulatory/pack-rules';
import {
  isPackId,
  parsePackVersionListQuery,
} from '@/modules/platform-administration/regulatory/pack-query';

export const metadata: Metadata = { title: 'Regulatory pack' };

const EYEBROW = 'Platform administration · Regulatory pack';
const VIEW = 'regulatory_pack.view';

interface RegulatoryPackPageProps {
  params: Promise<{ packId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * One regulatory pack: its facts, then its versions, newest version number first, with a status
 * filter in the URL. A version's number opens its record.
 */
export default async function RegulatoryPackPage({
  params,
  searchParams,
}: RegulatoryPackPageProps) {
  const { packId } = await params;
  if (!isPackId(packId)) notFound(); // before any read
  const path = `/platform-admin/regulatory-packs/${packId}`;

  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!canTenantWide(holder, VIEW)) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Regulatory pack" />
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const urlParams = toSearchParams(await searchParams);
  const query = parsePackVersionListQuery(urlParams);
  const [pack, versions, newest] = await Promise.all([
    load(getRegulatoryPack(packId)),
    load(listPackVersions(packId, query)),
    load(listPackVersions(packId, { page: 0, size: 1 })),
  ]);

  if (!pack.ok) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Regulatory pack" />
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
  const header = (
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
              href: `${path}/versions/new`,
            }}
          />
        ) : undefined
      }
      note={propose.note ?? undefined}
    />
  );

  if (!versions.ok) {
    return (
      <>
        {header}
        <SectionCard title="Versions">
          {versions.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={versions.problem} />
          )}
        </SectionCard>
      </>
    );
  }

  const redirectPage = lastPageIfPastEnd(versions.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(path, urlParams, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const fields: ToolbarField[] = [
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: PACK_VERSION_STATUSES.map((status) => ({
        value: status,
        label: PACK_VERSION_STATUS_LABELS[status],
      })),
    },
  ];
  const total = versions.value.page.totalItems;

  return (
    <>
      {header}
      <PageStack>
        <SectionCard title="Details">
          <DescriptionList
            items={[
              { label: 'Pack code', value: pack.value.packCode },
              { label: 'Market', value: countryLabel(pack.value.marketCode) },
              { label: 'Regulator', value: pack.value.regulator },
              { label: 'Licence class', value: pack.value.licenceClass },
              {
                label: 'Status',
                value: (
                  <StatusChip
                    value={pack.value.status}
                    label={PACK_STATUS_LABELS[pack.value.status]}
                  />
                ),
              },
            ]}
          />
        </SectionCard>
        <SectionCard
          title="Versions"
          description="Newest first. A version is proposed by one person and checked by a second."
        >
          <ListNavigationProvider>
            <Box sx={{ overflow: 'hidden', position: 'relative' }}>
              <ListToolbar
                timeZone="UTC"
                resultLabel={`${total} ${total === 1 ? 'version' : 'versions'}`}
                fields={fields}
              />
              <ListNavigationProgress />
              <ListBusyRegion>
                {versions.value.items.length === 0 ? (
                  <EmptyState
                    title="No versions"
                    description="No version of this pack has this status."
                  />
                ) : (
                  <PackVersionTable packId={packId} versions={versions.value.items} />
                )}
                <TablePaginationBar page={versions.value.page} />
              </ListBusyRegion>
            </Box>
          </ListNavigationProvider>
        </SectionCard>
      </PageStack>
    </>
  );
}
