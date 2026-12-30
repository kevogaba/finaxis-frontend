import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { PaymentFileTable } from '@/modules/payments/payment-files/components/payment-file-table';
import { PAYMENT_FILE_STATUSES } from '@/modules/payments/payment-files/payment-file-contract';
import { parsePaymentFileQuery } from '@/modules/payments/payment-files/payment-file-query';
import {
  PAYMENT_FILE_LABELS,
  PAYMENT_FILES_PATH,
} from '@/modules/payments/payment-files/payment-file-rules';
import {
  accountsOf,
  listPaymentFiles,
} from '@/modules/payments/payment-files/payment-file-service';
import { viewsPaymentFiles } from '@/modules/payments/payments-permissions';

export const metadata: Metadata = { title: 'Payment files' };

interface PaymentFilesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The files that pay members through a bank or a mobile money service. */
export default async function PaymentFilesPage({ searchParams }: PaymentFilesPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parsePaymentFileQuery(params);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const { profile } = selected;
  if (!viewsPaymentFiles(permissionHolder(profile))) {
    return (
      <Paper>
        <ForbiddenState />
      </Paper>
    );
  }
  const [files, timeZone] = await Promise.all([
    load(listPaymentFiles(query)),
    getOrganisationTimeZone(),
  ]);
  if (files.ok) {
    const page = lastPageIfPastEnd(files.value.page);
    if (page !== null) {
      redirect(hrefWith(PAYMENT_FILES_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = files.ok ? files.value.items : [];
  const [accounts, person] = await Promise.all([
    accountsOf(items),
    readPeople(
      items.map(({ proposedBy }) => proposedBy),
      profile,
    ),
  ]);
  const total = files.ok ? files.value.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={files.ok ? `${String(total)} ${total === 1 ? 'file' : 'files'}` : ''}
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: PAYMENT_FILE_STATUSES.map((value) => ({
                value,
                label: PAYMENT_FILE_LABELS[value],
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {!files.ok ? (
            <ErrorState problem={files.problem} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No payment files"
              description={
                query.status
                  ? 'No payment files match this filter.'
                  : 'A payment file pays many members at once through a bank or a mobile money service.'
              }
            />
          ) : (
            <PaymentFileTable
              files={items}
              accounts={accounts}
              person={person}
              timeZone={timeZone}
            />
          )}
          {files.ok && <TablePaginationBar page={files.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
