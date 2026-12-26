import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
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
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { readPeople } from '@/modules/members/changes/change-people';
import { ImportsTable } from '@/modules/members/imports/components/import-tables';
import {
  IMPORT_STATUSES,
  IMPORTS_PATH,
  NEW_IMPORT_PATH,
  parseImportQuery,
} from '@/modules/members/imports/import-query';
import { importStatus, seesImports, uploadsImports } from '@/modules/members/imports/import-rules';
import { listImports } from '@/modules/members/imports/import-service';
import { membersWorkspace } from '@/modules/members/members-module';
import { countLabel } from '@/modules/members/register/member-rules';

export const metadata: Metadata = { title: 'Imports' };

/** The files members were brought in with, the newest first. */
export default async function MemberImportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = toSearchParams(await searchParams);
  const query = parseImportQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const header = (
    <PageHeader
      eyebrow={membersWorkspace.name}
      title="Imports"
      description="Files of members brought in from an older system. Each is checked, then approved by somebody else."
      actions={
        uploadsImports(holder) ? (
          <HeaderActions
            subject="Imports"
            primary={{ id: 'new', label: 'Import members', href: NEW_IMPORT_PATH }}
          />
        ) : undefined
      }
    />
  );
  if (!seesImports(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  const [imports, timeZone] = await Promise.all([
    load(listImports(query)),
    getOrganisationTimeZone(),
  ]);
  if (imports.ok) {
    const page = lastPageIfPastEnd(imports.value.page);
    if (page !== null) {
      redirect(hrefWith(IMPORTS_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = imports.ok ? imports.value.items : [];
  const person = await readPeople(
    items.map(({ proposedBy }) => proposedBy),
    profile,
  );
  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            timeZone={timeZone}
            resultLabel={
              imports.ok
                ? countLabel(
                    imports.value.page.totalItems,
                    { one: 'import', many: 'imports' },
                    false,
                  )
                : ''
            }
            fields={[
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: IMPORT_STATUSES.map((status) => ({
                  value: status,
                  label: importStatus(status).label,
                })),
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {!imports.ok ? (
              <ErrorState problem={imports.problem} />
            ) : items.length === 0 ? (
              <EmptyState
                title="No imports"
                description={
                  query.status
                    ? 'No import has this status.'
                    : 'Nobody has brought members in from another system yet.'
                }
              />
            ) : (
              <ImportsTable imports={items} person={person} timeZone={timeZone} />
            )}
            {imports.ok && <TablePaginationBar page={imports.value.page} />}
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
