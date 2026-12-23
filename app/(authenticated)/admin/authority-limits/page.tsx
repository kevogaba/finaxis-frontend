import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAllTenantWide, canTenantWide, permissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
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
import { getRoleIndex, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { AuthorityLimitDirectoryTable } from '@/modules/administration/authority-limits/components/authority-limit-directory-table';
import {
  ACT_LABELS,
  SUBJECT_TYPE_LABELS,
  subjectLabel,
} from '@/modules/administration/authority-limits/authority-limit-rules';
import { parseAuthorityLimitListQuery } from '@/modules/administration/authority-limits/authority-limit-query';
import {
  AUTHORITY_LIMIT_STATUSES,
  AUTHORITY_OPERATION_CLASSES,
  AUTHORITY_SUBJECT_TYPES,
} from '@/modules/administration/authority-limits/authority-limit-contract';
import { listAuthorityLimits } from '@/modules/administration/authority-limits/authority-limit-service';
import { humanizeEnum } from '@/components/data-display/status-chip';

export const metadata: Metadata = { title: 'Authority limits' };

const PATH = '/admin/authority-limits';

interface AuthorityLimitsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AuthorityLimitsPage({ searchParams }: AuthorityLimitsPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseAuthorityLimitListQuery(params);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);

  const canPropose = canAllTenantWide(holder, withViews(['authority_limit.propose']));
  const header = (
    <PageHeader
      eyebrow="Administration"
      title="Authority limits"
      description="The most each role or person may approve or reverse in your institution's currency. A second person decides each limit."
      actions={
        canPropose ? (
          <HeaderActions
            subject="Authority limits"
            primary={{ id: 'new', label: 'New limit', href: '/admin/authority-limits/new' }}
          />
        ) : undefined
      }
    />
  );

  // The nav hides this page without authority_limit.view; a direct visit gets the inline state with
  // no backend call, as the regulatory profile does.
  if (!canTenantWide(holder, 'authority_limit.view')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const limits = await load(listAuthorityLimits(query));
  if (!limits.ok) {
    return (
      <>
        {header}
        <Paper>
          {limits.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={limits.problem} />
          )}
        </Paper>
      </>
    );
  }

  const redirectPage = lastPageIfPastEnd(limits.value.page);
  if (redirectPage !== null) {
    redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
  }

  // The list names its subjects and proposers only; the deciders are the record's to show.
  const [roleIndex, userNames] = await Promise.all([
    getRoleIndex(),
    resolveUserNames(
      limits.value.items.flatMap((limit) =>
        limit.userId === null ? [limit.proposedBy] : [limit.userId, limit.proposedBy],
      ),
    ),
  ]);
  const rows = limits.value.items.map((limit) => ({
    limit,
    subject:
      limit.subjectType === 'ROLE'
        ? subjectLabel(roleIndex.get(limit.roleId ?? '')?.name ?? null, limit.roleId ?? '')
        : subjectLabel(userNames.get(limit.userId ?? '') ?? null, limit.userId ?? ''),
    proposer: subjectLabel(userNames.get(limit.proposedBy) ?? null, limit.proposedBy),
  }));

  const total = limits.value.page.totalItems;
  const hasFilters = Boolean(query.subjectType ?? query.operationClass ?? query.status);

  return (
    <>
      {header}
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            // No datetime field here, so the zone is unused: no `GET /tenant` read for it.
            timeZone="UTC"
            resultLabel={`${total} ${total === 1 ? 'limit' : 'limits'}`}
            fields={[
              {
                kind: 'select',
                name: 'subject',
                label: 'Subject',
                allLabel: 'Roles and people',
                options: AUTHORITY_SUBJECT_TYPES.map((type) => ({
                  value: type,
                  label: SUBJECT_TYPE_LABELS[type],
                })),
              },
              {
                kind: 'select',
                name: 'act',
                label: 'Act',
                allLabel: 'All acts',
                options: AUTHORITY_OPERATION_CLASSES.map((act) => ({
                  value: act,
                  label: ACT_LABELS[act],
                })),
              },
              {
                kind: 'select',
                name: 'status',
                label: 'Status',
                allLabel: 'All statuses',
                options: AUTHORITY_LIMIT_STATUSES.map((status) => ({
                  value: status,
                  label: humanizeEnum(status),
                })),
              },
            ]}
          />
          <ListNavigationProgress />
          <ListBusyRegion>
            {rows.length === 0 ? (
              <EmptyState
                title="No authority limits"
                description={
                  hasFilters
                    ? 'No authority limits match these filters.'
                    : 'No authority limits exist yet.'
                }
              />
            ) : (
              <AuthorityLimitDirectoryTable rows={rows} />
            )}
            <TablePaginationBar page={limits.value.page} />
          </ListBusyRegion>
        </Paper>
      </ListNavigationProvider>
    </>
  );
}
