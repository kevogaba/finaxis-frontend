import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import CountertopsOutlined from '@mui/icons-material/CountertopsOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canActAtBranch, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { sumAmounts } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { DayFigures } from '@/modules/payments/my-till/components/day-figures';
import { MyTillActions } from '@/modules/payments/my-till/components/my-till-actions';
import { OpenTillForm } from '@/modules/payments/my-till/components/open-till-form';
import {
  branchRefusal,
  dayActs,
  dayFigures,
  MY_TILL_PATH,
  type DayAct,
} from '@/modules/payments/my-till/my-till-rules';
import { freeTills, getMyTill, listMovements } from '@/modules/payments/my-till/my-till-service';
import { WITHDRAW as SAVINGS_WITHDRAW } from '@/modules/deposits/withdrawals/withdrawal-rules';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import {
  CASH_TRANSFER_REQUEST,
  operatesTills,
  RECEIPT_RECORD,
} from '@/modules/payments/payments-permissions';
import { payingRefusal } from '@/modules/payments/cash-out/cash-out-rules';
import { MovementsSection } from '@/modules/payments/tills/components/movements-section';
import { TillCountSection } from '@/modules/payments/tills/components/till-count-section';
import { dayState, formatCash, tillState } from '@/modules/payments/tills/till-rules';
import { openBusinessDate } from '@/modules/payments/tills/till-service';
import { TellerApprovalTable } from '@/modules/payments/teller-approvals/components/teller-approval-table';
import { liveApprovals } from '@/modules/payments/teller-approvals/teller-approval-service';
import { TransferTable } from '@/modules/payments/transfers/components/transfer-table';
import { MOVING_SHOWN, movingCash, readEnds } from '@/modules/payments/transfers/transfer-service';

export const metadata: Metadata = { title: 'My till' };

const TITLE = 'My till';

interface MyTillPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The reader's own till: opening one, what is in it, what waits for them, and the way to its close. */
export default async function MyTillPage({ searchParams }: MyTillPageProps) {
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const problem = (props: { problem: null; description: string }) => (
    <PaymentsProblem section={TITLE} title={TITLE} {...props} />
  );
  if (!operatesTills(holder)) {
    return problem({ problem: null, description: "Your role doesn't let you hold a till." });
  }
  const [mine, branches, timeZone] = await Promise.all([
    load(getMyTill()),
    getBranchIndex(),
    getOrganisationTimeZone(),
  ]);
  if (!mine.ok) return <PaymentsProblem section={TITLE} title={TITLE} problem={mine.problem} />;
  const branchLabel = (id: string) => branches.get(id)?.name ?? `Branch ${shortId(id)}`;
  const contextOrganisationId = context.organization.id;
  const { held, totals, businessDate } = mine.value;

  if (!held) {
    const [tills, openDate] = await Promise.all([
      freeTills(holder, context.branch?.id ?? null, branchLabel),
      openBusinessDate(),
    ]);
    return (
      <>
        <PageHeader
          eyebrow="Payments"
          title={TITLE}
          description="You have not opened a till today. One person has one till a day."
        />
        {openDate === null ? (
          <Paper>
            <EmptyState
              title="The business day is not open"
              description="You can open a till once it is."
            />
          </Paper>
        ) : tills === null ? (
          <Paper>
            <ErrorState
              problem={{
                title: "The tills couldn't be read",
                message: 'Reload the page to try again.',
                code: null,
                requestId: null,
              }}
            />
          </Paper>
        ) : tills.options.length === 0 ? (
          <Paper>
            <EmptyState
              title="No till is free"
              description={
                context.branch
                  ? `Every till of ${context.branch.name} is in use, or it has none. Select another branch at the top of the page, or ask a supervisor.`
                  : 'Every till is in use, or none was added. Ask a supervisor.'
              }
            />
          </Paper>
        ) : (
          <SectionCard
            title="Open a till"
            description="Cash reaches it from the vault, once you have it open."
          >
            <OpenTillForm tills={tills} contextOrganisationId={contextOrganisationId} />
          </SectionCard>
        )}
      </>
    );
  }

  const { till, session } = held;
  const [movements, moving, asked] = await Promise.all([
    load(listMovements(session.id, parsePaging(query, 20))),
    session.status === 'CLOSED' ? { items: [], more: false } : movingCash(till.id),
    session.status === 'CLOSED' ? { items: [], more: false } : liveApprovals(session.id),
  ]);
  const lastPage = movements.ok ? lastPageIfPastEnd(movements.value.page) : null;
  if (lastPage !== null) {
    redirect(hrefWith(MY_TILL_PATH, query, { page: lastPage === 0 ? null : String(lastPage) }));
  }
  const [ends, askedMembers, person, people] = await Promise.all([
    readEnds(moving?.items ?? []),
    readMembers(
      (asked?.items ?? []).map(({ memberId }) => memberId),
      holder,
    ),
    readPeople(
      [...(moving?.items ?? []), ...(asked?.items ?? [])].map(({ requestedBy }) => requestedBy),
      profile,
    ),
    resolveUserNames(
      [session.tellerId, session.differenceDecidedBy, session.reopenedBy].filter(
        (id) => id !== null,
      ),
    ),
  ]);
  const { acts, note } = dayActs(
    held,
    businessDate,
    moving?.items.some(({ fromTillId }) => fromTillId === till.id) ?? false,
  );
  const elsewhere = branchRefusal(holder, till, branchLabel(till.branchId));
  const permitted: Partial<Record<DayAct, string>> = {
    take: RECEIPT_RECORD,
    send: CASH_TRANSFER_REQUEST,
    savings: SAVINGS_WITHDRAW,
  };
  const allowed = acts.filter((act) => {
    if (elsewhere !== null) return false;
    const pays = act === 'pay' || act === 'savings';
    if (pays && payingRefusal(held, businessDate, holder) !== null) return false;
    const code = permitted[act];
    return code === undefined || canActAtBranch(holder, code, till.branchId);
  });
  const state = session.status === 'CLOSED' ? dayState(session) : tillState(till, session);
  const format = (amount: string) => formatCash(amount, till.currencyCode);
  const { time } = formatInstant(session.openedAt, timeZone);
  return (
    <>
      <RecordHero
        avatar={{ kind: 'icon', icon: <CountertopsOutlined /> }}
        eyebrow={`Payments · ${TITLE}`}
        title={till.name}
        subtitle={`${branchLabel(till.branchId)} · ${formatBusinessDate(session.businessDate, 'long')} · opened ${time}`}
        status={<StatusChip value={session.status} label={state.label} tone={state.tone} />}
        actions={
          allowed.length > 0 ? (
            <MyTillActions
              subject={till.name}
              sessionId={session.id}
              acts={allowed}
              contextOrganisationId={contextOrganisationId}
            />
          ) : undefined
        }
        note={
          session.status === 'CLOSED'
            ? 'You closed your till for today. If that was a mistake, ask a supervisor to open the day again.'
            : (elsewhere ?? note)
        }
      />
      <PageStack>
        <DayFigures figures={dayFigures(held, totals, format, sumAmounts)} />
        {(asked === null || asked.more) && (
          <Alert severity="warning">
            {asked === null
              ? 'What you asked to do above your limit couldn’t be read. Reload the page to try again.'
              : 'Only the newest approvals were looked through. If something you asked for above your limit isn’t here, look for it under Tills and cash.'}
          </Alert>
        )}
        {asked !== null && asked.items.length > 0 && (
          <SectionCard
            title="Above your limit"
            description="Open what was approved to go on. It is good until your till closes."
          >
            <TellerApprovalTable
              approvals={asked.items}
              members={askedMembers}
              person={person}
              timeZone={timeZone}
              label="Above your limit"
            />
          </SectionCard>
        )}
        {moving === null ? (
          <Alert severity="warning">
            Cash on its way to or from your till couldn’t be read. Reload the page to try again.
          </Alert>
        ) : (
          moving.items.length > 0 && (
            <SectionCard
              title="Cash on its way"
              description="Open what is coming to you to count it and receive it."
            >
              <TransferTable
                transfers={moving.items}
                tills={ends}
                person={person}
                timeZone={timeZone}
                label="Cash on its way"
              />
              {moving.more && (
                <Box sx={{ px: 4.5, py: 3 }}>
                  <Alert severity="info" role="note">
                    Only the newest {MOVING_SHOWN} of each kind are shown. The rest are under Tills
                    and cash.
                  </Alert>
                </Box>
              )}
            </SectionCard>
          )
        )}
        <TillCountSection
          session={session}
          currencyCode={till.currencyCode}
          people={people}
          timeZone={timeZone}
        />
        <MovementsSection
          movements={movements}
          currencyCode={till.currencyCode}
          timeZone={timeZone}
          holder={holder}
        />
      </PageStack>
    </>
  );
}
