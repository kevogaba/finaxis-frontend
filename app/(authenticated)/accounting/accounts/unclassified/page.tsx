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
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import type { ClassificationRequirements } from '@/modules/accounting/classification/classification-contract';
import {
  canReadClassifications,
  parseUnclassifiedQuery,
  UNCLASSIFIED_PATH,
} from '@/modules/accounting/classification/classification-rules';
import {
  listUnclassified,
  readRequirements,
} from '@/modules/accounting/classification/classification-service';
import { UnclassifiedTable } from '@/modules/accounting/classification/components/unclassified-table';
import { CLASSIFICATION_SCHEMES } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Unclassified accounts' };

interface UnclassifiedPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Postable accounts without a reporting line (`gl_account.view`, tenant-wide). */
export default async function UnclassifiedPage({ searchParams }: UnclassifiedPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseUnclassifiedQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const header = (
    <PageHeader
      eyebrow="Accounting · Chart of accounts"
      title="Unclassified accounts"
      description="Active and inactive accounts that a financial statement or regulatory return would leave out."
    />
  );

  if (!canReadClassifications(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [result, requirements, timeZone] = await Promise.all([
    load(listUnclassified(query)),
    load(readRequirements()),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok || !requirements.ok) {
    const problem = !result.ok ? result.problem : !requirements.ok ? requirements.problem : null;
    return (
      <>
        {header}
        <Paper>{problem && <ErrorState problem={problem} />}</Paper>
      </>
    );
  }

  const { items: accounts, page } = result.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(
      hrefWith(UNCLASSIFIED_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }),
    );
  }

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={`${page.totalItems} ${page.totalItems === 1 ? 'account' : 'accounts'}`}
            fields={[
              {
                kind: 'select',
                name: 'scheme',
                label: 'Missing from',
                allLabel: 'Anything required',
                options: CLASSIFICATION_SCHEMES,
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {accounts.length > 0 ? (
              <UnclassifiedTable accounts={accounts} />
            ) : (
              <EmptyState {...emptyText(requirements.value, query.scheme !== null)} />
            )}
            {page.totalItems > 0 && <TablePaginationBar page={page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}

/** Why the list is empty: nothing to classify against, nothing asked for, or nothing missing. */
function emptyText(
  { packBound, requiredSchemes }: ClassificationRequirements,
  filtered: boolean,
): { title: string; description: string } {
  if (!packBound) {
    return {
      title: 'No regulatory pack is in force',
      description: 'Accounts can be classified once your institution has one.',
    };
  }
  if (!filtered && requiredSchemes.length === 0) {
    return {
      title: 'Your regulatory pack requires no reporting lines',
      description: 'Choose a statement or return to see the accounts it would leave out.',
    };
  }
  return {
    title: 'No unclassified accounts',
    description: 'Every account that needs a line here has one.',
  };
}
