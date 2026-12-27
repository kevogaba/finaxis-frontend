import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import PointOfSaleOutlined from '@mui/icons-material/PointOfSaleOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { TillActions } from '@/modules/payments/tills/components/till-actions';
import { TillCountSection } from '@/modules/payments/tills/components/till-count-section';
import { TillDaysTable } from '@/modules/payments/tills/components/till-days-table';
import { heldBy } from '@/modules/payments/tills/components/till-table';
import {
  differenceText,
  formatCash,
  KIND_LABELS,
  tillActs,
  tillPath,
  TILLS_PATH,
  tillState,
} from '@/modules/payments/tills/till-rules';
import {
  getTill,
  latestSession,
  listTillSessions,
  openBusinessDate,
  readDifferenceSwitch,
} from '@/modules/payments/tills/till-service';

export const metadata: Metadata = { title: 'Till' };

interface TillPageProps {
  params: Promise<{ tillId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One till: its cash now, the newest count, and each person's day at it. */
export default async function TillPage({ params, searchParams }: TillPageProps) {
  const { tillId } = await params;
  if (!UUID_PATTERN.test(tillId)) notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const [read, days, session] = await Promise.all([
    load(getTill(tillId)),
    load(listTillSessions(tillId, parsePaging(query, 20))),
    latestSession(tillId),
  ]);
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section="Tills and cash" title="Till" problem={read.problem} />;
  }
  const lastPage = days.ok ? lastPageIfPastEnd(days.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(tillPath(tillId), query, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const till = read.value;
  const holder = permissionHolder(selected.profile);
  const userId = selected.profile.user_id;
  const sessions = days.ok ? days.value.items : [];
  const [timeZone, branches, people, secondPerson, openDate] = await Promise.all([
    getOrganisationTimeZone(),
    getBranchIndex(),
    resolveUserNames(
      [...sessions, ...(session ? [session] : [])].flatMap((day) =>
        [day.tellerId, day.differenceDecidedBy, day.reopenedBy].filter((id) => id !== null),
      ),
    ),
    readDifferenceSwitch(session, userId, holder),
    openBusinessDate(),
  ]);
  const branchName = branches.get(till.branchId)?.name ?? `Branch ${shortId(till.branchId)}`;
  const { acts, note } = tillActs(till, session, {
    userId,
    holder,
    selectedBranchId: selected.context.branch?.id ?? null,
    branchName,
    secondPerson,
    openDate,
  });
  const state = tillState(till, session);
  return (
    <>
      <RecordHero
        back={{ href: TILLS_PATH, label: 'Back to tills and cash' }}
        avatar={{ kind: 'icon', icon: <PointOfSaleOutlined /> }}
        eyebrow={`Payments · ${KIND_LABELS[till.kind]}`}
        title={till.name}
        subtitle={`${till.code} · ${branchName}`}
        status={<StatusChip value={till.status} label={state.label} tone={state.tone} />}
        actions={
          acts.length > 0 ? (
            <TillActions
              tillId={till.id}
              subject={till.name}
              acts={acts}
              sessionId={session?.id ?? null}
              difference={differenceText(session?.difference ?? null, till.currencyCode)}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        <SectionCard title="Now">
          <DescriptionList
            items={[
              {
                label: 'Cash',
                value: `${formatCash(till.cashBalance, till.currencyCode)}${
                  till.overLimit ? ' (over its limit)' : ''
                }`,
              },
              {
                label: 'Most it may hold',
                value:
                  till.cashLimit === null
                    ? 'No limit'
                    : formatCash(till.cashLimit, till.currencyCode),
              },
              { label: 'Held by', value: heldBy(session, people) },
              { label: 'Branch', value: branchName },
              { label: 'Till ID', value: <CopyIdButton value={till.id} label="Till ID" /> },
            ]}
          />
        </SectionCard>
        {session && (
          <TillCountSection
            session={session}
            currencyCode={till.currencyCode}
            people={people}
            timeZone={timeZone}
          />
        )}
        <ListNavigationProvider>
          <SectionCard
            title="Days"
            description={`Each person's day at it, the newest first. Times are in ${timeZone}.`}
          >
            <ListNavigationProgress />
            <ListBusyRegion>
              {!days.ok ? (
                <ErrorState problem={days.problem} />
              ) : sessions.length === 0 ? (
                <EmptyState title="Nobody has opened it yet" description="Each day shows here." />
              ) : (
                <>
                  <TillDaysTable
                    sessions={sessions}
                    currencyCode={till.currencyCode}
                    people={people}
                    timeZone={timeZone}
                  />
                  <TablePaginationBar page={days.value.page} />
                </>
              )}
            </ListBusyRegion>
          </SectionCard>
        </ListNavigationProvider>
      </PageStack>
    </>
  );
}
