import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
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
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { CHART_TEMPLATE_STATUSES } from '@/modules/accounting/reference-data';
import { PackTemplatesTable } from '@/modules/platform-administration/regulatory/components/pack-templates-table';
import { isPackId } from '@/modules/platform-administration/regulatory/pack-query';
import {
  packPath,
  parsePackTemplatesQuery,
} from '@/modules/platform-administration/regulatory/reference-data-query';
import { listPackTemplates } from '@/modules/platform-administration/regulatory/reference-data-service';

export const metadata: Metadata = { title: 'Chart templates' };

interface PackTemplatesPageProps {
  params: Promise<{ packId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The pack's chart templates. An institution on the pack can adopt an active one. */
export default async function PackTemplatesPage({ params, searchParams }: PackTemplatesPageProps) {
  const { packId } = await params;
  if (!isPackId(packId)) notFound(); // before any read
  // The layout says why when the pack can't be shown.
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!canTenantWide(holder, 'regulatory_pack.view')) return null;

  const urlParams = toSearchParams(await searchParams);
  const query = parsePackTemplatesQuery(urlParams);
  const result = await load(listPackTemplates(packId, query));
  if (!result.ok) {
    return (
      <SectionCard title="Chart templates">
        {result.problem.code === 'forbidden' ? (
          <ForbiddenState />
        ) : (
          <ErrorState problem={result.problem} />
        )}
      </SectionCard>
    );
  }
  const { items, page } = result.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(
      hrefWith(`${packPath(packId)}/templates`, urlParams, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }

  return (
    <SectionCard title="Chart templates">
      <ListNavigationProvider>
        <ListToolbar
          timeZone="UTC"
          resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'template' : 'templates'}`}
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: CHART_TEMPLATE_STATUSES,
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {items.length > 0 ? (
            <PackTemplatesTable packId={packId} templates={items} />
          ) : (
            <EmptyState
              title={
                query.status === undefined ? 'No chart templates' : 'No templates with this status'
              }
              description={
                query.status === undefined
                  ? 'This pack offers its institutions no chart of accounts to start from.'
                  : 'Choose another status, or show all of them.'
              }
            />
          )}
          <TablePaginationBar page={page} />
        </ListBusyRegion>
      </ListNavigationProvider>
    </SectionCard>
  );
}
