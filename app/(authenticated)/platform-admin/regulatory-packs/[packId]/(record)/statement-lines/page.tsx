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
import { CLASSIFICATION_SCHEMES } from '@/modules/accounting/reference-data';
import { PackLinesTable } from '@/modules/platform-administration/regulatory/components/pack-lines-table';
import { isPackId } from '@/modules/platform-administration/regulatory/pack-query';
import {
  packPath,
  parsePackLinesQuery,
} from '@/modules/platform-administration/regulatory/reference-data-query';
import { listPackReportingLines } from '@/modules/platform-administration/regulatory/reference-data-service';

export const metadata: Metadata = { title: 'Reporting lines' };

interface PackReportingLinesPageProps {
  params: Promise<{ packId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The pack's reporting lines in force on a date: today, unless the reader picks another. */
export default async function PackReportingLinesPage({
  params,
  searchParams,
}: PackReportingLinesPageProps) {
  const { packId } = await params;
  if (!isPackId(packId)) notFound(); // before any read
  // The layout says why when the pack can't be shown.
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!canTenantWide(holder, 'regulatory_pack.view')) return null;

  const urlParams = toSearchParams(await searchParams);
  const query = parsePackLinesQuery(urlParams);
  const result = await load(listPackReportingLines(packId, query));
  if (!result.ok) {
    return (
      <SectionCard title="Reporting lines">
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
      hrefWith(`${packPath(packId)}/statement-lines`, urlParams, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }

  return (
    <SectionCard
      title="Reporting lines"
      description="The lines in force today, unless you choose another date."
    >
      <ListNavigationProvider>
        <ListToolbar
          timeZone="UTC"
          resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'line' : 'lines'}`}
          fields={[
            {
              kind: 'select',
              name: 'scheme',
              label: 'Statement',
              allLabel: 'All statements',
              options: CLASSIFICATION_SCHEMES,
            },
            // The platform uses today when there is no date.
            { kind: 'date', name: 'as_of', label: 'In force on' },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {items.length > 0 ? (
            <PackLinesTable lines={items} />
          ) : (
            <EmptyState
              title="No reporting lines"
              description="No line was in force for this statement and date."
            />
          )}
          <TablePaginationBar page={page} />
        </ListBusyRegion>
      </ListNavigationProvider>
    </SectionCard>
  );
}
