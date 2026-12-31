import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { TillSavingsForm } from '@/modules/deposits/withdrawals/components/till-savings-form';
import { withdrawsAt } from '@/modules/deposits/withdrawals/withdrawal-rules';
import { savingsAtTill, signersOf } from '@/modules/deposits/withdrawals/withdrawal-service';
import { getMember } from '@/modules/members/record/member-record-service';
import { FindPayeeForm } from '@/modules/payments/cash-out/components/find-payee-form';
import { payingRefusal, TILL_SAVINGS_PATH } from '@/modules/payments/cash-out/cash-out-rules';
import { getMyTill } from '@/modules/payments/my-till/my-till-service';
import { operatesTills } from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { formatCash } from '@/modules/payments/tills/till-rules';

const TITLE = 'Take out savings';
const SECTION = 'My till';

/** Never the member's name or number: a title is kept in the browser's history. */
export const metadata: Metadata = { title: TITLE };

interface TillSavingsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Savings a member takes out in cash at the reader's own till, in one step. */
export default async function TillSavingsPage({ searchParams }: TillSavingsPageProps) {
  const memberId = toSearchParams(await searchParams).get('member') ?? '';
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
  const refusal = payingRefusal(held, businessDate, holder);
  if (held === null || refusal !== null) {
    return refuse(refusal ?? 'You have no till open.', 'You can’t pay cash now');
  }
  const { till, session } = held;
  const allowed = withdrawsAt(holder, selected.context.branch?.id ?? null, till.branchId);
  if (allowed === 'none') {
    return refuse("Your role doesn't let you take savings out at this till's branch.");
  }
  if (allowed === 'select-branch') {
    return refuse(
      'Select the till’s branch at the top of the page, then come back.',
      'Select another branch first',
    );
  }
  const contextOrganisationId = selected.context.organization.id;
  const page = (body: ReactNode, who?: string) => (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={[who, `${till.name} holds ${formatCash(till.cashBalance, till.currencyCode)}`]
          .filter(Boolean)
          .join(' · ')}
      />
      {body}
    </>
  );
  if (!UUID_PATTERN.test(memberId)) {
    return page(
      <SectionCard title="Who is at the counter?">
        <FindPayeeForm to="savings" contextOrganisationId={contextOrganisationId} />
      </SectionCard>,
    );
  }
  const [member, savings] = await Promise.all([
    load(getMember(memberId)),
    load(savingsAtTill(memberId, till)),
  ]);
  const failed = !member.ok ? member.problem : !savings.ok ? savings.problem : null;
  if (!member.ok || !savings.ok) {
    return page(<Paper>{failed && <ErrorState problem={failed} />}</Paper>);
  }
  const who = [member.value.displayName, member.value.memberNumber].filter(Boolean).join(' · ');
  const { accounts, more } = savings.value;
  const [first] = accounts;
  return page(
    <PageStack>
      <SectionCard
        title="What they take out"
        description="It leaves the account and your till at once. Above your own limit, a colleague approves it before you pay."
        actions={
          <Link component={NextLink} href={TILL_SAVINGS_PATH} variant="body2">
            Another member
          </Link>
        }
      >
        {first ? (
          <TillSavingsForm
            // The form keeps what was typed for one member only.
            key={memberId}
            sessionId={session.id}
            memberId={memberId}
            cashInTill={till.cashBalance}
            currencyCode={till.currencyCode}
            accounts={accounts}
            // Who may sign goes with the member, so every account has the same.
            signers={await signersOf(memberId, first.outlook)}
            contextOrganisationId={contextOrganisationId}
          />
        ) : (
          <EmptyState
            title="No savings to take out here"
            description="They have no open savings account at this till’s branch, or the money in it is fixed for a period. Member deposits are paid back only when a member leaves."
          />
        )}
      </SectionCard>
      {more && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Only their first 10 open accounts at this branch are offered. Take money out of another
          from the account’s own page.
        </Typography>
      )}
    </PageStack>,
    who,
  );
}
