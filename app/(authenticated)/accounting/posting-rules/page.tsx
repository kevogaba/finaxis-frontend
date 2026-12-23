import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { EmptyState } from '@/components/data-display/empty-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { NotUsedYet } from '@/modules/accounting/posting-rules/components/not-used-yet';
import { PageFailure } from '@/modules/accounting/posting-rules/components/page-failure';
import { PostingRulesTable } from '@/modules/accounting/posting-rules/components/posting-rules-table';
import {
  DEFAULT_RULE_PAGE_SIZE,
  parsePostingRulesQuery,
} from '@/modules/accounting/posting-rules/posting-rule-query';
import {
  canCreatePostingRule,
  canReadPostingRules,
} from '@/modules/accounting/posting-rules/posting-rule-rules';
import { listPostingRules } from '@/modules/accounting/posting-rules/posting-rule-service';

export const metadata: Metadata = { title: 'Posting rules' };

interface PostingRulesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The rules in code order, one cursor page at a time, with the platform's one filter: the event. */
export default async function PostingRulesPage({ searchParams }: PostingRulesPageProps) {
  let query = parsePostingRulesQuery(toSearchParams(await searchParams));
  const [selected, timeZone] = await Promise.all([
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!canReadPostingRules(holder)) return <PageFailure title="Posting rules" />;

  let restarted = query.malformed;
  let result = await load(listPostingRules(query));
  // The platform refuses a cursor it can't read (400 invalid_parameter): show the first page.
  if (!result.ok && query.cursor !== null && result.problem.code === 'invalid_parameter') {
    restarted = true;
    query = { ...query, cursor: null };
    result = await load(listPostingRules(query));
  }
  if (!result.ok) return <PageFailure title="Posting rules" problem={result.problem} />;

  const { items: rules, nextCursor } = result.value;
  const firstPage = query.cursor === null;
  const none = rules.length === 0 && firstPage;
  return (
    <>
      <PageHeader
        eyebrow={accountingWorkspace.name}
        title="Posting rules"
        description="Which accounts each business event debits and credits. Open a rule to see its versions."
        actions={
          <HeaderActions
            subject="posting rules"
            primary={
              canCreatePostingRule(holder)
                ? { id: 'new', label: 'New rule', href: '/accounting/posting-rules/new' }
                : null
            }
            secondary={{
              id: 'dry-run',
              label: 'Dry run',
              href: '/accounting/posting-rules/dry-run',
            }}
          />
        }
      />
      <PageStack>
        <NotUsedYet />
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar
              timeZone={timeZone}
              resultLabel={`${String(rules.length)} ${rules.length === 1 ? 'rule' : 'rules'} on this page`}
              fields={[
                {
                  kind: 'search',
                  name: 'event_code',
                  label: 'Event code',
                  placeholder: 'e.g. SAVINGS_DEPOSIT',
                  maxLength: 64,
                  clears: ['cursor', 'trail'],
                  error: query.eventCodeInvalid
                    ? "That can't be an event code, so every rule is shown."
                    : undefined,
                },
              ]}
            />
            <ListNavigationProgress />
            <ListBusyRegion>
              {restarted && (
                <Box sx={{ px: 4, pt: 3 }}>
                  <Alert severity="info" role="note">
                    That page link is no longer valid, so the first page is shown.
                  </Alert>
                </Box>
              )}
              {rules.length > 0 && <PostingRulesTable rules={rules} />}
              {rules.length === 0 && !firstPage && (
                <Box sx={{ px: 4, py: 4, textAlign: 'center' }}>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    No more rules.
                  </Typography>
                </Box>
              )}
              {none && (
                <EmptyState
                  title={
                    query.eventCode === null ? 'No posting rules yet' : 'No rule for this event'
                  }
                  description={
                    query.eventCode === null
                      ? 'A rule says which accounts one business event posts to.'
                      : 'The whole event code must match. Clear the filter to see every rule.'
                  }
                />
              )}
              {!none && (
                <CursorPaginationBar
                  nextCursor={nextCursor}
                  shown={rules.length}
                  defaultSize={DEFAULT_RULE_PAGE_SIZE}
                  restart={restarted}
                />
              )}
            </ListBusyRegion>
          </Paper>
        </ListNavigationProvider>
      </PageStack>
    </>
  );
}
