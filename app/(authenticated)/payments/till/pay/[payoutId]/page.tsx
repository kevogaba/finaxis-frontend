import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { PayCashForm } from '@/modules/payments/cash-out/components/pay-cash-form';
import { payingRefusal, payoutRefusal } from '@/modules/payments/cash-out/cash-out-rules';
import { getMyTill } from '@/modules/payments/my-till/my-till-service';
import { operatesTills } from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { paidByTeller, payoutPath, payoutSource } from '@/modules/payments/payouts/payout-rules';
import { getPayout } from '@/modules/payments/payouts/payout-service';
import { allowsPayout } from '@/modules/payments/teller-approvals/teller-approval-rules';
import { getTellerApproval } from '@/modules/payments/teller-approvals/teller-approval-service';
import { formatCash } from '@/modules/payments/tills/till-rules';

/** Never the member's name or number: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Pay cash out' };

const TITLE = 'Pay cash out';
const SECTION = 'My till';
const CANT_PAY = 'You can’t pay this now';
const TAKEN_WARNING = (
  <Alert severity="warning">
    The money left the savings account and waits here. It isn’t paid yet, so don’t give the cash.
  </Alert>
);

interface PayOnePageProps {
  params: Promise<{ payoutId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One payout, paid in cash at the reader's own till. */
export default async function PayOnePage({ params, searchParams }: PayOnePageProps) {
  const { payoutId } = await params;
  if (!UUID_PATTERN.test(payoutId)) notFound();
  const query = toSearchParams(await searchParams);
  const approvalId = query.get('approval') ?? '';
  /** Set right after the money left a savings account, when this till could not pay it. */
  const taken = query.get('taken');
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const refuse = (description: string, heading?: string) => (
    <PaymentsProblem
      section={SECTION}
      title={TITLE}
      problem={null}
      heading={heading}
      description={description}
    />
  );
  if (!operatesTills(holder)) return refuse("Your role doesn't let you hold a till.");
  const [mine, read] = await Promise.all([load(getMyTill()), load(getPayout(payoutId))]);
  if (!mine.ok) return <PaymentsProblem section={SECTION} title={TITLE} problem={mine.problem} />;
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title={TITLE} problem={read.problem} />;
  }
  const { held, businessDate } = mine.value;
  const payout = read.value;
  const refusal =
    payingRefusal(held, businessDate, holder) ??
    (held === null ? null : payoutRefusal(payout, held, holder));
  if (held === null || refusal !== null) {
    const why = refusal ?? 'You have no till open.';
    // The till may have changed since the money left the account, which still has to be said.
    if (taken === null || !(payout.status === 'APPROVED' || paidByTeller(payout))) {
      return refuse(why, CANT_PAY);
    }
    return (
      <>
        <PageHeader eyebrow={`Payments · ${SECTION}`} title={TITLE} />
        <PageStack>
          {TAKEN_WARNING}
          <Paper>
            <ForbiddenState
              title={CANT_PAY}
              description={`${why} The payout waits until a teller can pay it.`}
              action={
                <Link component={NextLink} href={payoutPath(payout.id)}>
                  See payout {payout.number}
                </Link>
              }
            />
          </Paper>
        </PageStack>
      </>
    );
  }
  const [members, branches, approval] = await Promise.all([
    readMembers([payout.memberId], holder),
    getBranchIndex(),
    UUID_PATTERN.test(approvalId) ? load(getTellerApproval(approvalId)) : null,
  ]);
  const member = members.get(payout.memberId);
  const name = member?.displayName ?? `Member ${shortId(payout.memberId)}`;
  const who = [name, member?.memberNumber].filter(Boolean).join(' · ');
  const approved =
    approval?.ok === true &&
    allowsPayout(approval.value, { sessionId: held.session.id, payoutId: payout.id });
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={`${who} · ${held.till.name}`}
      />
      <PageStack>
        {taken !== null && TAKEN_WARNING}
        {approval !== null && (
          <Alert severity={approved ? 'success' : 'warning'}>
            {approved
              ? 'A colleague approved this. The approval is good once, for exactly this payout.'
              : 'The approval in this address can’t be used: it is good once, for one payout, until your till closes.'}
          </Alert>
        )}
        <SectionCard
          title={formatCash(payout.amount, payout.currencyCode)}
          description="Paying it is final. If you pay by mistake, it can’t be undone here."
        >
          <DescriptionList
            items={[
              {
                label: 'Member',
                value: member ? (
                  <Link component={NextLink} href={`/members/${payout.memberId}`}>
                    {who}
                  </Link>
                ) : (
                  who
                ),
              },
              { label: 'For', value: payoutSource(payout.sourceModule) },
              {
                label: 'Payout',
                value: (
                  <Link component={NextLink} href={payoutPath(payout.id)}>
                    {payout.number}
                  </Link>
                ),
              },
              {
                label: 'Branch',
                value: branches.get(payout.branchId)?.name ?? `Branch ${shortId(payout.branchId)}`,
              },
              {
                label: 'In your till',
                value: formatCash(held.till.cashBalance, held.till.currencyCode),
              },
            ]}
          />
        </SectionCard>
        <SectionCard title="Give the member the cash">
          <PayCashForm
            sessionId={held.session.id}
            payoutId={payout.id}
            memberId={payout.memberId}
            amount={payout.amount}
            currencyCode={payout.currencyCode}
            {...(approved && { approvalId })}
            aboveLimit={taken === 'above' && !approved}
            who={who}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
