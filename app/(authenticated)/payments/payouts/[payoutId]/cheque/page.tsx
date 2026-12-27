import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { viewsSettlementAccounts } from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { payoutSource } from '@/modules/payments/payouts/payout-rules';
import { getPayout } from '@/modules/payments/payouts/payout-service';
import { formatCash } from '@/modules/payments/tills/till-rules';
import { WriteChequeForm } from '@/modules/payments/written-cheques/components/write-cheque-form';
import { writesChequeOf } from '@/modules/payments/written-cheques/written-cheque-rules';
import { chequeAccountChoices } from '@/modules/payments/written-cheques/written-cheque-service';

/** Never the member's name: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Write a cheque' };

const TITLE = 'Write a cheque';
const SECTION = 'Paying members';

/** The cheque that pays one approved payout. */
export default async function WriteChequePage({
  params,
}: {
  params: Promise<{ payoutId: string }>;
}) {
  const { payoutId } = await params;
  if (!UUID_PATTERN.test(payoutId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const read = await load(getPayout(payoutId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title={TITLE} problem={read.problem} />;
  }
  const payout = read.value;
  if (!writesChequeOf(payout, holder) || !viewsSettlementAccounts(holder)) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        heading="No cheque can be written here"
        description="A cheque is written once, for an approved payout that is paid by cheque, by somebody who prepares payouts at its branch and sees the bank accounts."
      />
    );
  }
  const [accounts, members] = await Promise.all([
    load(chequeAccountChoices(payout, holder)),
    readMembers([payout.memberId], holder),
  ]);
  if (!accounts.ok) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={accounts.problem} />;
  }
  const member = members.get(payout.memberId);
  const who = [
    member?.displayName ?? `Member ${shortId(payout.memberId)}`,
    member?.memberNumber,
    payoutSource(payout.sourceModule),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <>
      <PageHeader eyebrow={`Payments · Payout ${payout.number}`} title={TITLE} description={who} />
      {accounts.value.options.length === 0 ? (
        <Paper>
          <EmptyState
            title="No account to write a cheque on"
            description="It needs a bank account in use, in the payout’s currency, at a branch where you prepare payouts. They are set up under Accounts and layouts."
          />
        </Paper>
      ) : (
        <SectionCard
          title={formatCash(payout.amount, payout.currencyCode)}
          description="Write the paper cheque for exactly this, and record it here before you hand it over. The money leaves the account in your books at once."
        >
          <WriteChequeForm
            payoutId={payout.id}
            accounts={accounts.value}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      )}
    </>
  );
}
