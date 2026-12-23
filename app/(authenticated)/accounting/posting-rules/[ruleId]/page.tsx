import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AddOutlined from '@mui/icons-material/AddOutlined';
import RuleOutlined from '@mui/icons-material/RuleOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { BlockedButton } from '@/components/data-display/blocked-button';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { CursorPaginationBar } from '@/components/data-display/cursor-pagination-bar';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { parseCursorPaging } from '@/lib/api/cursor-paging';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate } from '@/lib/format';
import { NotUsedYet } from '@/modules/accounting/posting-rules/components/not-used-yet';
import { PageFailure } from '@/modules/accounting/posting-rules/components/page-failure';
import { RuleVersionsTable } from '@/modules/accounting/posting-rules/components/rule-versions-table';
import type { VersionSummary } from '@/modules/accounting/posting-rules/posting-rule-contract';
import {
  canReadPostingRules,
  canWriteVersions,
  isInProgress,
  isPostingRuleNotFound,
} from '@/modules/accounting/posting-rules/posting-rule-rules';
import {
  getPostingRule,
  listRuleVersions,
} from '@/modules/accounting/posting-rules/posting-rule-service';
import { windowState } from '@/modules/accounting/posting-rules/version-window';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'Posting rule' };

const DEFAULT_VERSION_PAGE_SIZE = 20;

interface PostingRulePageProps {
  params: Promise<{ ruleId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What answers the event today, from every version the platform has (`complete`), else nothing. */
function todayNote(
  versions: readonly VersionSummary[],
  complete: boolean,
  businessDate: string | null,
): { severity: 'success' | 'warning'; text: string } | null {
  if (businessDate === null) return null;
  const day = formatBusinessDate(businessDate, 'short');
  const current = versions.find((version) => windowState(version, businessDate) === 'current');
  if (current) {
    return {
      severity: 'success',
      text: `Version ${String(current.number)} is in force on the business date, ${day}.`,
    };
  }
  if (!complete) return null;
  return {
    severity: 'warning',
    text: `No version is in force on the business date, ${day}. A posting for this event would find no answer in this rule.`,
  };
}

export default async function PostingRulePage({ params, searchParams }: PostingRulePageProps) {
  const { ruleId } = await params;
  if (!UUID_PATTERN.test(ruleId)) notFound();
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!canReadPostingRules(holder)) return <PageFailure title="Posting rule" />;

  const paging = parseCursorPaging(toSearchParams(await searchParams), DEFAULT_VERSION_PAGE_SIZE);
  let cursor = paging.malformed ? null : paging.cursor;
  let restarted = paging.malformed;
  const [read, firstRead, latest, date] = await Promise.all([
    load(getPostingRule(ruleId)),
    load(listRuleVersions(ruleId, { cursor, size: paging.size })),
    // Newest first, so a later page doesn't show whether a version is in preparation.
    cursor === null ? null : load(listRuleVersions(ruleId, { cursor: null, size: 1 })),
    load(getBusinessDate()),
  ]);
  if (!read.ok) {
    if (isPostingRuleNotFound(read.problem.code)) notFound();
    return <PageFailure title="Posting rule" problem={read.problem} />;
  }
  let versions = firstRead;
  if (!versions.ok && cursor !== null && versions.problem.code === 'invalid_parameter') {
    restarted = true;
    cursor = null;
    versions = await load(listRuleVersions(ruleId, { cursor, size: paging.size }));
  }

  const rule = read.value;
  const businessDate = date.ok ? date.value.date : null;
  const items = versions.ok ? versions.value.items : [];
  const newestRead = latest ?? versions;
  const newest = newestRead.ok ? newestRead.value.items[0] : undefined;
  const note =
    versions.ok && cursor === null
      ? todayNote(items, versions.value.nextCursor === null, businessDate)
      : null;
  // Newest first, and a rule has one version in preparation at most, so it is the newest.
  const inProgress = newest !== undefined && isInProgress(newest.status) ? newest : null;
  const base = `/accounting/posting-rules/${rule.id}`;
  const newVersion = canWriteVersions(holder) ? (
    !newestRead.ok ? (
      <BlockedButton
        label="New version"
        reason="We couldn't read the newest version, so we can't tell whether one is in preparation. Reload the page."
      />
    ) : inProgress ? (
      <BlockedButton
        label="New version"
        reason={`Version ${String(inProgress.number)} is in preparation. Finish or cancel it first.`}
      />
    ) : (
      <Button
        component={NextLink}
        href={`${base}/versions/new${newest ? `?from=${newest.id}` : ''}`}
        variant="contained"
        startIcon={<AddOutlined />}
      >
        New version
      </Button>
    )
  ) : undefined;

  return (
    <>
      <RecordHero
        back={{ href: '/accounting/posting-rules', label: 'Back to posting rules' }}
        avatar={{ kind: 'icon', icon: <RuleOutlined /> }}
        eyebrow="Accounting · Posting rule"
        title={rule.name}
        subtitle={rule.code}
        actions={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 2 }}>
            <Button
              component={NextLink}
              href={`/accounting/posting-rules/dry-run?rule=${rule.id}`}
              variant="outlined"
            >
              Dry run
            </Button>
            {newVersion}
          </Box>
        }
      />
      <Box sx={{ display: 'grid', gap: 3, mt: 3 }}>
        {note && <Alert severity={note.severity}>{note.text}</Alert>}
        <NotUsedYet />
        <SectionCard
          title="Versions"
          description="The status says how far a version got. Its dates say when it answers the event: a replaced or retired version still answers for its own days."
        >
          {!versions.ok && <ErrorState problem={versions.problem} />}
          {versions.ok && (
            <ListNavigationProvider>
              {restarted && (
                <Alert severity="info" role="note" sx={{ m: 4 }}>
                  That page link is no longer valid, so the first page is shown.
                </Alert>
              )}
              {items.length === 0 ? (
                <EmptyState
                  title={cursor === null ? 'No versions yet' : 'No more versions'}
                  description={
                    cursor === null
                      ? 'This rule answers nothing until its first version is approved.'
                      : 'Go back to the previous page.'
                  }
                />
              ) : (
                <RuleVersionsTable versions={items} businessDate={businessDate} />
              )}
              {(items.length > 0 || cursor !== null) && (
                <CursorPaginationBar
                  nextCursor={versions.value.nextCursor}
                  shown={items.length}
                  defaultSize={DEFAULT_VERSION_PAGE_SIZE}
                  restart={restarted}
                />
              )}
            </ListNavigationProvider>
          )}
        </SectionCard>
        <SectionCard
          title="When the rule applies"
          description="This can't be changed. For another event, product class or currency, create another rule."
        >
          <DescriptionList
            items={[
              { label: 'Event code', value: rule.eventCode },
              { label: 'Product class', value: rule.productClass ?? 'Any' },
              { label: 'Currency', value: rule.currencyCode ?? 'Any' },
              { label: 'Description', value: rule.description ?? '—' },
              { label: 'Rule ID', value: <CopyIdButton value={rule.id} label="Rule ID" /> },
            ]}
          />
        </SectionCard>
      </Box>
    </>
  );
}
