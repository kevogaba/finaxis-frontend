import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { FileLayoutTable } from '@/modules/payments/file-layouts/components/file-layout-table';
import { FILE_KINDS, LAYOUT_STATUSES } from '@/modules/payments/file-layouts/file-layout-contract';
import { parseLayoutQuery } from '@/modules/payments/file-layouts/file-layout-query';
import {
  KIND_LABELS,
  LAYOUTS_PATH,
  managesLayouts,
  STATUS_LABELS,
} from '@/modules/payments/file-layouts/file-layout-rules';
import { listFileLayouts } from '@/modules/payments/file-layouts/file-layout-service';
import { paymentsWorkspace } from '@/modules/payments/payments-module';

export const metadata: Metadata = { title: 'File layouts' };

interface FileLayoutsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** How each bank, mobile-money provider and employer lays out its files. The workspace's layout has
 * already refused a reader without the view. */
export default async function FileLayoutsPage({ searchParams }: FileLayoutsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseLayoutQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const layouts = await load(listFileLayouts(query));
  if (layouts.ok) {
    const page = lastPageIfPastEnd(layouts.value.page);
    if (page !== null) {
      redirect(hrefWith(LAYOUTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const total = layouts.ok ? layouts.value.page.totalItems : 0;
  const manages = managesLayouts(holder);
  return (
    <>
      <PageHeader
        eyebrow={paymentsWorkspace.name}
        title="File layouts"
        description="How each bank, mobile money provider and employer lays out its files."
        actions={
          manages ? (
            <HeaderActions
              subject="file layouts"
              primary={{ id: 'new', label: 'New layout', href: `${LAYOUTS_PATH}/new` }}
            />
          ) : undefined
        }
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone="UTC"
            resultLabel={layouts.ok ? `${total} ${total === 1 ? 'layout' : 'layouts'}` : ''}
            fields={[
              {
                kind: 'select',
                name: 'kind',
                label: 'Used for',
                allLabel: 'All files',
                options: FILE_KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] })),
              },
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: LAYOUT_STATUSES.map((status) => ({
                  value: status,
                  label: STATUS_LABELS[status],
                })),
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {!layouts.ok ? (
              <ErrorState problem={layouts.problem} />
            ) : layouts.value.items.length === 0 ? (
              <EmptyState
                title="No file layouts"
                description={
                  query.kind || query.status
                    ? 'No layouts match these filters.'
                    : manages
                      ? 'Add a layout for each file you get from a bank or an employer, or send to one. Bank accounts then say which one they use.'
                      : 'No layout has been added yet.'
                }
              />
            ) : (
              <FileLayoutTable layouts={layouts.value.items} />
            )}
            {layouts.ok && <TablePaginationBar page={layouts.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
