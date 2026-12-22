import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { PackTable } from '@/modules/platform-administration/regulatory/components/pack-table';
import { listRegulatoryPacks } from '@/modules/platform-administration/regulatory/pack-service';
import { PACK_STATUSES } from '@/modules/platform-administration/regulatory/pack-contract';
import { PACK_STATUS_LABELS } from '@/modules/platform-administration/regulatory/pack-rules';
import { parsePackListQuery } from '@/modules/platform-administration/regulatory/pack-query';
import { countryOptions } from '@/modules/platform-administration/tenants/tenant-rules';

export const metadata: Metadata = { title: 'Regulatory packs' };

const PATH = '/platform-admin/regulatory-packs';
const VIEW = 'regulatory_pack.view';

interface RegulatoryPacksPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * The platform's regulatory packs, by pack code, server-paginated with the filters in the URL. The
 * platform checks `regulatory_pack.view` tenant-wide on every route, so a caller without it gets no
 * read.
 */
export default async function RegulatoryPacksPage({ searchParams }: RegulatoryPacksPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);

  const header = (
    <PageHeader
      eyebrow="Platform administration"
      title="Regulatory packs"
      description="The rules each market's institutions follow, one pack per market, regulator and licence class. A pack's versions are proposed and checked by two people."
    />
  );

  if (!canTenantWide(holder, VIEW)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const query = parsePackListQuery(params);
  const packs = await load(listRegulatoryPacks(query));
  if (!packs.ok) {
    return (
      <>
        {header}
        <Paper>
          {packs.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={packs.problem} />
          )}
        </Paper>
      </>
    );
  }

  const redirectPage = lastPageIfPastEnd(packs.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const total = packs.value.page.totalItems;
  const fields: ToolbarField[] = [
    {
      kind: 'select',
      name: 'market_code',
      label: 'Market',
      allLabel: 'All markets',
      options: countryOptions().map((option) => ({ value: option.value, label: option.label })),
    },
    {
      kind: 'select',
      name: 'status',
      label: 'Status',
      allLabel: 'All statuses',
      options: PACK_STATUSES.map((status) => ({
        value: status,
        label: PACK_STATUS_LABELS[status],
      })),
    },
  ];

  const body: ReactNode =
    packs.value.items.length === 0 ? (
      <EmptyState
        title="No regulatory packs"
        description="No pack is recorded for these filters."
      />
    ) : (
      <PackTable packs={packs.value.items} />
    );

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={`${total} ${total === 1 ? 'pack' : 'packs'}`}
            fields={fields}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {body}
            <TablePaginationBar page={packs.value.page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
