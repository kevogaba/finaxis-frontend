import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { getMember } from '@/modules/members/record/member-record-service';
import { ChequeForm } from '@/modules/payments/cheques/components/cheque-form';
import { StartChequeForm } from '@/modules/payments/cheques/components/start-cheque-form';
import { NEW_CHEQUE_PATH } from '@/modules/payments/cheques/cheque-rules';
import { chequeAccounts } from '@/modules/payments/cheques/cheque-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { recordsReceipts } from '@/modules/payments/receipts/receipt-rules';
import { businessToday } from '@/modules/payments/receipts/receipt-service';

/** Never whose cheque: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Record a cheque' };

const TITLE = 'Record a cheque';
const SECTION = 'Cheques received';

interface NewChequePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** A cheque a member pays with: whose payment it is, then what is printed on it. */
export default async function NewChequePage({ searchParams }: NewChequePageProps) {
  const memberId = toSearchParams(await searchParams).get('member') ?? '';
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!recordsReceipts(holder)) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        description="Your role doesn't let you record cheques."
      />
    );
  }
  const contextOrganisationId = selected.context.organization.id;
  const page = (children: ReactNode, who?: string) => (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={who ?? 'It pays nothing until the bank has the money.'}
      />
      {children}
    </>
  );
  const accounts = await load(chequeAccounts(holder));
  if (!accounts.ok) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={accounts.problem} />;
  }
  const { currencyCode } = accounts.value;
  if (currencyCode === null) {
    return page(
      <Paper>
        <EmptyState
          title="No account to pay a cheque into"
          description="A branch where you may record money needs two accounts in use: the bank account, and an account where cheques wait until the bank pays them. They are set up under Accounts and layouts."
        />
      </Paper>,
    );
  }
  if (!UUID_PATTERN.test(memberId)) {
    return page(
      <SectionCard title="Whose payment is it?">
        <StartChequeForm contextOrganisationId={contextOrganisationId} />
      </SectionCard>,
    );
  }
  const [member, today] = await Promise.all([load(getMember(memberId)), businessToday()]);
  if (!member.ok) {
    return page(
      <Paper>
        <ErrorState problem={member.problem} />
      </Paper>,
    );
  }
  return page(
    <SectionCard
      title="The cheque"
      description="It pays nothing until the bank has the money."
      actions={
        <Link component={NextLink} href={NEW_CHEQUE_PATH} variant="body2">
          Change the member
        </Link>
      }
    >
      <ChequeForm
        key={memberId}
        memberId={memberId}
        accounts={accounts.value}
        currencyCode={currencyCode}
        today={today}
        contextOrganisationId={contextOrganisationId}
      />
    </SectionCard>,
    [member.value.displayName, member.value.memberNumber].filter(Boolean).join(' · '),
  );
}
