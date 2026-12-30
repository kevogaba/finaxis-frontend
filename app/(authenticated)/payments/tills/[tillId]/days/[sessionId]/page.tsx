import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import CountertopsOutlined from '@mui/icons-material/CountertopsOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { getTillSession, listMovements } from '@/modules/payments/my-till/my-till-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { MovementsSection } from '@/modules/payments/tills/components/movements-section';
import { TillCountSection } from '@/modules/payments/tills/components/till-count-section';
import { dayPath, dayState, formatCash, tillPath } from '@/modules/payments/tills/till-rules';
import { getTill } from '@/modules/payments/tills/till-service';

export const metadata: Metadata = { title: 'Day at a till' };

interface TillDayPageProps {
  params: Promise<{ tillId: string; sessionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One person's day at a till: its count, and every movement of its cash. */
export default async function TillDayPage({ params, searchParams }: TillDayPageProps) {
  const { tillId, sessionId } = await params;
  if (!UUID_PATTERN.test(tillId) || !UUID_PATTERN.test(sessionId)) notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const [till, day, movements] = await Promise.all([
    load(getTill(tillId)),
    load(getTillSession(sessionId)),
    load(listMovements(sessionId, parsePaging(query, 20))),
  ]);
  for (const read of [till, day]) {
    if (read.ok) continue;
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section="Tills and cash" title="Day" problem={read.problem} />;
  }
  if (!till.ok || !day.ok || day.value.tillId !== till.value.id) notFound();
  const path = dayPath(tillId, sessionId);
  const lastPage = movements.ok ? lastPageIfPastEnd(movements.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(path, query, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const session = day.value;
  const { name, currencyCode } = till.value;
  const [timeZone, people] = await Promise.all([
    getOrganisationTimeZone(),
    resolveUserNames(
      [session.tellerId, session.differenceDecidedBy, session.reopenedBy].filter(
        (id) => id !== null,
      ),
    ),
  ]);
  const time = (instant: string) => formatInstant(instant, timeZone).time;
  const state = dayState(session);
  return (
    <>
      <RecordHero
        back={{ href: tillPath(tillId), label: `Back to ${name}` }}
        avatar={{ kind: 'icon', icon: <CountertopsOutlined /> }}
        eyebrow="Payments · Day at a till"
        title={`${name}, ${formatBusinessDate(session.businessDate, 'long')}`}
        subtitle={`Held by ${people.get(session.tellerId) ?? shortId(session.tellerId)}`}
        status={<StatusChip value={session.status} label={state.label} tone={state.tone} />}
      />
      <PageStack>
        <SectionCard title="The day">
          <DescriptionList
            items={[
              { label: 'Opened', value: time(session.openedAt) },
              { label: 'Closed', value: session.closedAt ? time(session.closedAt) : 'Not yet' },
              {
                label: 'Cash at opening',
                value: formatCash(session.openingBalance, currencyCode),
              },
            ]}
          />
        </SectionCard>
        <TillCountSection
          session={session}
          currencyCode={currencyCode}
          people={people}
          timeZone={timeZone}
        />
        <MovementsSection
          movements={movements}
          currencyCode={currencyCode}
          timeZone={timeZone}
          holder={permissionHolder(selected.profile)}
        />
      </PageStack>
    </>
  );
}
