import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import { ListToolbar, type ToolbarChip } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import {
  AuditEventDrawer,
  type AuditDrawerDetail,
} from '@/modules/administration/audit/components/audit-event-drawer';
import { AuditActorPicker } from '@/modules/administration/audit/components/audit-actor-picker';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { formatInstant, shortId } from '@/lib/format';
import { humanizeEnum } from '@/components/data-display/status-chip';
import {
  CONFIGURATION_ENTITY_TYPES,
  configurationWindowProblem,
  parseConfigurationChangeQuery,
} from '@/modules/administration/configuration-changes/configuration-change-query';
import {
  changeKindLabel,
  entityTypeName,
  toConfigurationChangeRows,
  valueDetail,
} from '@/modules/administration/configuration-changes/configuration-change-rows';
import { listConfigurationChanges } from '@/modules/administration/configuration-changes/configuration-change-service';
import { ConfigurationChangeTable } from '@/modules/administration/configuration-changes/components/configuration-change-table';

export const metadata: Metadata = { title: 'Configuration changes' };

const PATH = '/admin/configuration-changes';
const VIEW = 'config_change.view';

interface ConfigurationChangesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function header() {
  return (
    <PageHeader
      eyebrow="Administration"
      title="Configuration changes"
      description="Who changed which configuration value, when, and from what to what. Sensitive values are hidden."
    />
  );
}

export default async function ConfigurationChangesPage({
  searchParams,
}: ConfigurationChangesPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseConfigurationChangeQuery(params);
  const eventId = params.get('event');

  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);

  // The route is checked tenant-wide (config_change.view): a holder of it elsewhere gets the inline
  // state with no read, as does anyone without it.
  if (!canTenantWide(holder, VIEW)) {
    return (
      <>
        {header()}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const timeZone = await getOrganisationTimeZone();
  const window = configurationWindowProblem(query);
  const result = window ? null : await load(listConfigurationChanges(query, timeZone));

  if (result && !result.ok) {
    return (
      <>
        {header()}
        <Paper>
          {result.problem.code === 'forbidden' ? (
            <ForbiddenState />
          ) : (
            <ErrorState problem={result.problem} />
          )}
        </Paper>
      </>
    );
  }

  if (result?.ok) {
    const redirectPage = lastPageIfPastEnd(result.value.page);
    if (redirectPage !== null) {
      redirect(hrefWith(PATH, params, { page: redirectPage === 0 ? null : String(redirectPage) }));
    }
  }

  const changes = result?.ok ? result.value.items : [];
  const total = result?.ok ? result.value.page.totalItems : 0;
  const names = await resolveUserNames(
    [
      ...changes.flatMap((change) => [change.actorUserId, change.approvedBy]),
      ...(query.actorId ? [query.actorId] : []),
    ].filter((id): id is string => id !== null),
  );
  const lookups = { names, timeZone };

  const rows = toConfigurationChangeRows(changes, lookups, {
    detail: (changeId) => hrefWith(PATH, params, { event: changeId }),
    actor: (actorId) => hrefWith(PATH, params, { actorId, page: null, event: null }),
  });

  // The log has no detail route, so the drawer reads the change from this page's rows. Closing the
  // drawer removes `event`; a filter change keeps it, so the drawer opens again if the change is on
  // the new page. An `event` that is not on this page gets a note instead of a drawer.
  const change = eventId ? changes.find((candidate) => candidate.id === eventId) : undefined;
  const unknownEvent = eventId !== null && change === undefined;
  const occurred = change ? formatInstant(change.occurredAt, timeZone) : null;
  // The branch index is read only for a drawer that names a branch.
  const branchName =
    change?.branchId !== null && change?.branchId !== undefined
      ? ((await getBranchIndex()).get(change.branchId)?.name ?? change.branchId)
      : '—';
  const drawer: AuditDrawerDetail | null =
    change && occurred
      ? {
          title: `${changeKindLabel(change.changeKind)} · ${change.columnAffected}`,
          occurred: `${occurred.date} · ${occurred.time} (${timeZone})`,
          facts: [
            { label: 'Configuration', value: entityTypeName(change.entityType) },
            { label: 'Entity ID', value: change.entityId },
            { label: 'Module', value: change.module },
            { label: 'Table', value: change.tableAffected },
            { label: 'Column', value: change.columnAffected },
            { label: 'Change', value: humanizeEnum(change.changeKind) },
            {
              label: 'Changed by',
              value: change.actorUserId
                ? (names.get(change.actorUserId) ?? change.actorUserId)
                : 'System',
            },
            {
              label: 'Approved by',
              value: change.approvedBy ? (names.get(change.approvedBy) ?? change.approvedBy) : '—',
            },
            { label: 'Branch', value: branchName },
            { label: 'Request ID', value: change.requestId ?? '—' },
          ],
          before: valueDetail(change.oldValueJson, change.valueMasked),
          after: valueDetail(change.newValueJson, change.valueMasked),
        }
      : null;

  const actorChip: ToolbarChip | null = query.actorId
    ? {
        label: `Actor: ${names.get(query.actorId) ?? shortId(query.actorId)}`,
        removeParam: 'actorId',
      }
    : null;
  const hasFilters = Boolean(query.entityType ?? query.actorId ?? query.from ?? query.to);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Configuration changes"
        description="Who changed which configuration value, when, and from what to what. Sensitive values are hidden."
      />
      <ListNavigationProvider>
        <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
          <ListToolbar
            resultLabel={window ? '' : `${total} ${total === 1 ? 'change' : 'changes'}`}
            chips={actorChip ? [actorChip] : []}
            timeZone={timeZone}
            fields={[
              {
                kind: 'select',
                name: 'entityType',
                label: 'Configuration',
                allLabel: 'All configuration',
                options: CONFIGURATION_ENTITY_TYPES,
              },
              { kind: 'date', name: 'from', label: 'From' },
              { kind: 'date', name: 'to', label: 'To' },
            ]}
          >
            {canTenantWide(holder, 'user.view') && <AuditActorPicker actorId={query.actorId} />}
          </ListToolbar>
          <ListNavigationProgress />
          <ListBusyRegion>
            {unknownEvent && (
              <Typography variant="body2" sx={{ px: 4, pt: 3, color: 'text.secondary' }}>
                That change is not on this page. Use the filters or the page controls to find it.
              </Typography>
            )}
            {window ? (
              <Alert severity="warning" sx={{ m: 4 }}>
                The To date is before the From date, so no changes are listed.
              </Alert>
            ) : rows.length === 0 ? (
              <EmptyState
                title="No configuration changes"
                description={
                  hasFilters
                    ? 'No changes match these filters.'
                    : 'No configuration has been changed yet.'
                }
              />
            ) : (
              <ConfigurationChangeTable rows={rows} timeZone={timeZone} />
            )}
            <TablePaginationBar page={result?.ok ? result.value.page : emptyPage(query.size)} />
          </ListBusyRegion>
        </Paper>
        {drawer && (
          <AuditEventDrawer detail={drawer} closeHref={hrefWith(PATH, params, { event: null })} />
        )}
      </ListNavigationProvider>
    </>
  );
}

function emptyPage(size: number) {
  return {
    number: 0,
    size,
    totalItems: 0,
    totalPages: 0,
    hasNext: false,
    hasPrevious: false,
  };
}
