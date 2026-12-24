import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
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
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { AdoptionsTable } from '@/modules/accounting/chart-templates/components/adoptions-table';
import { OfferedTemplatesTable } from '@/modules/accounting/chart-templates/components/offered-templates-table';
import {
  canReadTemplates,
  parseTemplatesQuery,
  TEMPLATES_PATH,
} from '@/modules/accounting/chart-templates/template-rules';
import {
  listAdoptions,
  listOfferedTemplates,
} from '@/modules/accounting/chart-templates/template-service';
import { CHART_TEMPLATE_ADOPTION_STATUSES } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Chart templates' };

interface TemplatesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The chart templates on offer, and every request to adopt one, newest first. */
export default async function ChartTemplatesPage({ searchParams }: TemplatesPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseTemplatesQuery(params);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  if (profile === undefined || !canReadTemplates(permissionHolder(profile))) {
    return (
      <Paper>
        <ForbiddenState title="You don't have access to the chart of accounts" />
      </Paper>
    );
  }

  const [offered, requests, timeZone] = await Promise.all([
    load(listOfferedTemplates()),
    load(listAdoptions(query)),
    getOrganisationTimeZone(),
  ]);
  // A hand-edited page the platform refuses goes back to the first page.
  if (
    !requests.ok &&
    requests.problem.code === 'accounting.history_page_invalid' &&
    params.has('page')
  ) {
    redirect(hrefWith(TEMPLATES_PATH, params, { page: null }));
  }
  const lastPage = requests.ok ? lastPageIfPastEnd(requests.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(TEMPLATES_PATH, params, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const templates = offered.ok ? offered.value.items : [];
  const names = requests.ok
    ? await resolveUserNames(requests.value.items.map((adoption) => adoption.createdBy))
    : new Map<string, string>();

  return (
    <PageStack>
      <SectionCard
        title="Templates on offer"
        description="Your regulatory pack offers these. An institution can adopt one, once, before it has any account."
      >
        {!offered.ok ? (
          <ErrorState problem={offered.problem} />
        ) : templates.length > 0 ? (
          <>
            <OfferedTemplatesTable templates={templates} />
            {offered.value.page.totalItems > templates.length && (
              <Box sx={{ px: 4, py: 3 }}>
                <Alert severity="info">
                  Showing the first {templates.length} of {offered.value.page.totalItems} templates.
                </Alert>
              </Box>
            )}
          </>
        ) : (
          <EmptyState
            title="No templates on offer"
            description="Either no regulatory pack is in force for your institution, or its pack has no template yet."
          />
        )}
      </SectionCard>
      <SectionCard title="Requests">
        {requests.ok ? (
          <ListNavigationProvider>
            <ListToolbar
              timeZone={timeZone}
              resultLabel={`${requests.value.page.totalItems} ${requests.value.page.totalItems === 1 ? 'request' : 'requests'}`}
              fields={[
                {
                  kind: 'select',
                  name: 'status',
                  label: 'Status',
                  allLabel: 'All statuses',
                  options: CHART_TEMPLATE_ADOPTION_STATUSES,
                },
              ]}
            />
            <ListNavigationProgress />
            <ListBusyRegion>
              {requests.value.items.length > 0 ? (
                <AdoptionsTable
                  adoptions={requests.value.items}
                  templates={templates}
                  names={names}
                  callerId={profile.user_id}
                  timeZone={timeZone}
                  caption="Requests"
                />
              ) : query.status === null ? (
                <EmptyState
                  title="No requests yet"
                  description="Open a template to see its accounts and request it."
                />
              ) : (
                <EmptyState
                  title="No requests with this status"
                  description="Choose another status, or show all of them."
                />
              )}
              {requests.value.page.totalItems > 0 && (
                <TablePaginationBar page={requests.value.page} />
              )}
            </ListBusyRegion>
          </ListNavigationProvider>
        ) : (
          <ErrorState problem={requests.problem} />
        )}
      </SectionCard>
    </PageStack>
  );
}
