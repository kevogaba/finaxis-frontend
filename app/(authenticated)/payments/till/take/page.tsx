import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { getMember } from '@/modules/members/record/member-record-service';
import { getMyTill } from '@/modules/payments/my-till/my-till-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { operatesTills } from '@/modules/payments/payments-permissions';
import { StartCashForm } from '@/modules/payments/receipts/components/start-cash-form';
import { TakeCashForm } from '@/modules/payments/receipts/components/take-cash-form';
import {
  branchesPaid,
  cashRefusal,
  explainObligations,
  obligationRows,
  reachesBranches,
  takeCashPath,
} from '@/modules/payments/receipts/receipt-rules';
import { getObligations } from '@/modules/payments/receipts/receipt-service';
import { allowsCash } from '@/modules/payments/teller-approvals/teller-approval-rules';
import { getTellerApproval } from '@/modules/payments/teller-approvals/teller-approval-service';
import { cashAmountProblem } from '@/modules/payments/transfers/transfer-form';

/** Never the member's name or number: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Take cash' };

const TITLE = 'Take cash';
const SECTION = 'My till';

interface TakeCashPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** A member's cash at the reader's own till: who pays and how much, then what it pays. */
export default async function TakeCashPage({ searchParams }: TakeCashPageProps) {
  const query = toSearchParams(await searchParams);
  const memberId = query.get('member') ?? '';
  const amount = query.get('amount') ?? '';
  const approvalId = query.get('approval') ?? '';
  const loanId = query.get('loan') ?? '';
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
  const mine = await load(getMyTill());
  if (!mine.ok) return <PaymentsProblem section={SECTION} title={TITLE} problem={mine.problem} />;
  const { held, businessDate } = mine.value;
  const refusal = cashRefusal(held, businessDate, holder);
  if (held === null || refusal !== null) {
    return refuse(refusal ?? 'You have no till open.', 'You can’t take cash now');
  }
  const { till, session } = held;
  const contextOrganisationId = selected.context.organization.id;
  const page = (children: ReactNode, who?: string) => (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={[who, till.name].filter(Boolean).join(' · ')}
      />
      {children}
    </>
  );
  const start = (id: string | null) => (
    <SectionCard title={id === null ? 'Who is paying?' : 'How much?'}>
      <StartCashForm
        // The form keeps what was typed for one member only.
        key={id}
        memberId={id}
        currencyCode={till.currencyCode}
        amount=""
        contextOrganisationId={contextOrganisationId}
      />
    </SectionCard>
  );
  if (!UUID_PATTERN.test(memberId)) return page(start(null));

  const member = await load(getMember(memberId));
  if (!member.ok) {
    return page(
      <Paper>
        <ErrorState problem={member.problem} />
      </Paper>,
    );
  }
  const who = [member.value.displayName, member.value.memberNumber].filter(Boolean).join(' · ');
  if (cashAmountProblem(amount, till.currencyCode) !== null) {
    return page(start(member.value.id), who);
  }
  const [read, branches, approval] = await Promise.all([
    load(getObligations(memberId, amount)),
    getBranchIndex(),
    UUID_PATTERN.test(approvalId) ? load(getTellerApproval(approvalId)) : null,
  ]);
  if (!read.ok) {
    return page(
      <Paper>
        <ErrorState problem={explainObligations(read.problem)} />
      </Paper>,
      who,
    );
  }
  const approved =
    approval?.ok === true &&
    allowsCash(approval.value, { sessionId: session.id, memberId, amount });
  const branchLabel = (id: string) => branches.get(id)?.name ?? `Branch ${shortId(id)}`;
  return page(
    <PageStack>
      {approval !== null && (
        <Alert severity={approved ? 'success' : 'warning'}>
          {approved
            ? 'A colleague approved this. The approval is good once, for exactly this amount.'
            : 'The approval in this address can’t be used: it is good once, for one member and amount, until your till closes.'}
        </Alert>
      )}
      {!reachesBranches(holder, till.branchId, branchesPaid(read.value)) && (
        <Alert severity="warning">
          Part of this goes to another branch, and your role doesn’t let you pass money on to it.
          Change the split, or ask a colleague who may.
        </Alert>
      )}
      <SectionCard
        title="What it pays"
        description="Nothing is recorded until you take the cash."
        actions={
          <Link component={NextLink} href={takeCashPath(memberId)} variant="body2">
            Change the amount
          </Link>
        }
      >
        <TakeCashForm
          key={`${memberId}:${amount}:${loanId}`}
          sessionId={session.id}
          memberId={memberId}
          amount={amount}
          read={read.value}
          rows={obligationRows(read.value, till.branchId, branchLabel)}
          {...(approved && { approvalId })}
          {...(UUID_PATTERN.test(loanId) && { loanId })}
          who={who}
          contextOrganisationId={contextOrganisationId}
        />
      </SectionCard>
    </PageStack>,
    who,
  );
}
