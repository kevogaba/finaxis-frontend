import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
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
import { USER_STATUSES } from '@/modules/administration/users/user-contract';
import { userStatusLabel } from '@/modules/administration/users/user-rules';
import { PLATFORM_USERS_DESCRIPTION } from '@/modules/platform-administration/users/account-rules';
import { GlobalUserDirectoryTable } from '@/modules/platform-administration/users/components/global-user-directory-table';
import {
  hasGlobalUserFilters,
  parseGlobalUserListQuery,
} from '@/modules/platform-administration/users/global-user-query';
import {
  INSTITUTION_OPTION_LIMIT,
  listGlobalUsers,
  listInstitutionOptions,
} from '@/modules/platform-administration/users/global-user-service';
import { PLATFORM_USERS_HREF } from '@/modules/platform-administration/users/institution-user-query';

export const metadata: Metadata = { title: 'Users' };

const PATH = PLATFORM_USERS_HREF;

interface PlatformUsersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Everyone with an account, across all institutions (BG-10, spec §11.3):
 * `GET /platform/users`, searched by name, username or email, and filtered by account status or
 * by an institution the account belongs to. */
export default async function PlatformUsersPage({ searchParams }: PlatformUsersPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseGlobalUserListQuery(params);
  const selected = await getCurrentContextProfile();
  // The Institution filter's options are `GET /platform/tenants`, which needs `tenant.view`
  // tenant-wide: without it there is no read (the platform audits every refusal as a denial), no
  // filter, and no `organisation_id` from the URL either: a filter nobody can see or clear would
  // still narrow the list.
  const canListInstitutions =
    selected.kind === 'resolved' &&
    canTenantWide(permissionHolder(selected.profile), 'tenant.view');
  if (!canListInstitutions) delete query.organisationId;
  // The toolbar compares its options with the URL's own spelling, so a UUID in upper case would
  // show "All institutions" over a filtered list: redirect to the canonical, lower-case one.
  const rawInstitution = params.get('organisationId');
  if (query.organisationId && rawInstitution !== query.organisationId) {
    redirect(hrefWith(PATH, params, { organisationId: query.organisationId }));
  }
  const [users, institutions] = await Promise.all([
    load(listGlobalUsers(query)),
    canListInstitutions ? load(listInstitutionOptions()) : Promise.resolve(null),
  ]);

  const header = (
    <PageHeader
      eyebrow="Platform administration"
      title="Users"
      description={PLATFORM_USERS_DESCRIPTION}
    />
  );

  if (!users.ok) {
    return (
      <>
        {header}
        <Paper>
          {users.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={users.problem} />
          )}
        </Paper>
      </>
    );
  }

  const redirectPage = lastPageIfPastEnd(users.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  const total = users.value.page.totalItems;
  const institutionList = institutions?.ok ? institutions.value : null;
  const institutionOptions = institutionList
    ? institutionList.items.map((item) => ({ value: item.id, label: item.displayName }))
    : [];
  // An institution from the URL is applied, so it must stay selectable (not render as "All") even
  // when it is past the first page of institutions.
  if (query.organisationId && !institutionOptions.some((o) => o.value === query.organisationId)) {
    institutionOptions.unshift({ value: query.organisationId, label: 'Selected institution' });
  }
  const moreInstitutions =
    institutionList !== null && institutionList.page.totalItems > INSTITUTION_OPTION_LIMIT;
  // A holder of `tenant.view` whose read failed: say so, with the reference, never the backend's
  // text.
  const institutionFailure = institutions && !institutions.ok ? institutions.problem : null;

  const fields: ToolbarField[] = [
    { kind: 'search', name: 'q', label: 'Search', placeholder: 'Name, username or email' },
    {
      kind: 'select',
      name: 'userStatus',
      label: 'Account status',
      allLabel: 'All account statuses',
      options: USER_STATUSES.map((value) => ({ value, label: userStatusLabel(value) })),
    },
    ...(institutionList || query.organisationId
      ? [
          {
            kind: 'select',
            name: 'organisationId',
            label: 'Institution',
            allLabel: 'All institutions',
            options: institutionOptions,
          } satisfies ToolbarField,
        ]
      : []),
  ];

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            // The platform workspace shows UTC; no datetime field here, so the zone is unused.
            timeZone="UTC"
            resultLabel={`${total} ${total === 1 ? 'user' : 'users'}`}
            fields={fields}
          />
          {institutionFailure && (
            <Typography
              variant="caption"
              role="status"
              sx={{ display: 'block', px: 3, pb: 2, color: 'text.secondary' }}
            >
              The Institution filter couldn&apos;t be loaded.
              {institutionFailure.requestId && ` Reference: ${institutionFailure.requestId}`}
            </Typography>
          )}
          {moreInstitutions && (
            <Typography
              variant="caption"
              sx={{ display: 'block', px: 3, pb: 2, color: 'text.secondary' }}
            >
              The Institution filter lists the first {INSTITUTION_OPTION_LIMIT} institutions by
              name.
            </Typography>
          )}
          <ListNavigationProgress />
          <ListBusyRegion>
            {users.value.items.length === 0 ? (
              <EmptyState
                title="No users"
                description={
                  hasGlobalUserFilters(query)
                    ? 'No users match these filters.'
                    : 'No accounts have been created yet.'
                }
              />
            ) : (
              <GlobalUserDirectoryTable
                users={users.value.items}
                sort={query.sort}
                sortHref={(field) =>
                  hrefWith(PATH, params, {
                    sortBy: field,
                    sortDir: query.sort.by === field && query.sort.dir === 'ASC' ? 'DESC' : 'ASC',
                    page: null,
                  })
                }
              />
            )}
            <TablePaginationBar page={users.value.page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
