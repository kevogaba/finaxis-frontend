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
import { formatBusinessDate, shortId } from '@/lib/format';
import { JoinForm } from '@/modules/payments/check-off/components/join-form';
import { monthOf } from '@/modules/payments/check-off/cycle-rules';
import { getCycle } from '@/modules/payments/check-off/cycle-service';
import { joinsPayments } from '@/modules/payments/check-off/remittance-rules';
import {
  employerPayments,
  getRemittance,
  getRemittanceSummary,
} from '@/modules/payments/check-off/remittance-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { employerNames } from '@/modules/payments/receipts/receipt-service';
import { formatCash } from '@/modules/payments/tills/till-rules';

export const metadata: Metadata = { title: 'Join to their payment' };

const TITLE = 'Join to their payment';
const SECTION = 'Check-off';

/** Which payment an employer's file explains, and whose money didn't come. */
export default async function JoinPaymentPage({
  params,
}: {
  params: Promise<{ cycleId: string; fileId: string }>;
}) {
  const { cycleId, fileId } = await params;
  if (!UUID_PATTERN.test(cycleId) || !UUID_PATTERN.test(fileId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!joinsPayments(holder)) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        description="Your role doesn't let you join a file to a payment."
      />
    );
  }
  const [file, cycle] = await Promise.all([load(getRemittance(fileId)), load(getCycle(cycleId))]);
  for (const read of [file, cycle]) {
    if (read.ok) continue;
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title={TITLE} problem={read.problem} />;
  }
  if (!file.ok || !cycle.ok || file.value.cycleId !== cycleId) notFound();
  const { status, amount, currencyCode } = file.value;
  if (status !== 'READ' || amount === null) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        description="This file isn't waiting for a payment."
      />
    );
  }
  const { employerId, period } = cycle.value;
  const [summary, payments, names] = await Promise.all([
    load(getRemittanceSummary(fileId)),
    employerPayments(cycle.value),
    employerNames([employerId], holder),
  ]);
  if (!summary.ok) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={summary.problem} />;
  }
  if (!payments.ok) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={payments.problem} />;
  }
  const employer = names.get(employerId) ?? `Employer ${shortId(employerId)}`;
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={`${employer}, ${monthOf(period)}. The members are credited from the payment, never from the file alone.`}
      />
      {payments.value.payments.length === 0 ? (
        <Paper>
          <EmptyState
            title="No payment from them yet"
            description={`Nothing is recorded as received from ${employer}. Once the money is in, record it under Receipts as paid by this employer, then come back.`}
          />
        </Paper>
      ) : (
        <SectionCard title="The payment">
          <JoinForm
            cycleId={cycleId}
            remittanceId={fileId}
            fileAmount={amount}
            currencyCode={currencyCode}
            payments={payments.value.payments.map((receipt) => ({
              value: receipt.id,
              label: `${formatCash(receipt.amount, receipt.currencyCode)} · ${formatBusinessDate(receipt.valueDate, 'short')} · ${receipt.number}`,
              amount: receipt.amount,
            }))}
            truncated={payments.value.truncated}
            totals={summary.value.totals}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      )}
    </>
  );
}
