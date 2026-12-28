import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { toQueryString, toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import {
  registeredEmployerOptions,
  getEmployer,
} from '@/modules/members/employers/employer-service';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';
import { getMember } from '@/modules/members/record/member-record-service';
import { getAccount } from '@/modules/payments/accounts/settlement-account-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { ReceiveForm } from '@/modules/payments/receipts/components/receive-form';
import { StartReceivingForm } from '@/modules/payments/receipts/components/start-receiving-form';
import {
  branchesPaid,
  explainObligations,
  obligationRows,
  payerIn,
  reachesBranches,
  recordsReceipts,
  RECEIVE_PATH,
} from '@/modules/payments/receipts/receipt-rules';
import {
  businessToday,
  getObligations,
  receivingAccounts,
} from '@/modules/payments/receipts/receipt-service';
import { formatCash } from '@/modules/payments/tills/till-rules';
import { cashAmountProblem } from '@/modules/payments/transfers/transfer-form';

/** Never whose money: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Record money received' };

const TITLE = 'Record money received';
const SECTION = 'Receipts';

interface ReceivePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const payerLine = (member: { displayName: string; memberNumber: string | null }) =>
  [member.displayName, member.memberNumber].filter(Boolean).join(' · ');

/** Money already in a bank account or float: where, how much and whose, then what it pays. */
export default async function ReceivePage({ searchParams }: ReceivePageProps) {
  const query = toSearchParams(await searchParams);
  const [accountId, amount] = [query.get('account') ?? '', query.get('amount') ?? ''];
  const payer = payerIn(query);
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
        description="Your role doesn't let you record money received."
      />
    );
  }
  const contextOrganisationId = selected.context.organization.id;
  const page = (children: ReactNode, what?: string) => (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={
          what ??
          'Money already in a bank account or float. Cash is taken at a till, under My till.'
        }
      />
      {children}
    </>
  );
  const accounts = await load(receivingAccounts(holder));
  if (!accounts.ok) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={accounts.problem} />;
  }
  const { options, currencyCode, truncated } = accounts.value;
  if (currencyCode === null) {
    return page(
      <Paper>
        {truncated ? (
          <EmptyState
            title="No account of yours was found"
            description="Only the first 100 accounts are looked through, and you may record money into none of them. A colleague who works with the account can record it."
          />
        ) : (
          <EmptyState
            title="No account to record money into"
            description="Somebody has to add a bank account or float, and somebody else approve it, at a branch where you may record money."
          />
        )}
      </Paper>,
    );
  }
  const chosen = options.some(({ value }) => value === accountId);
  if (!chosen || payer === null || cashAmountProblem(amount, currencyCode) !== null) {
    const known = payer?.from === 'member' ? await load(getMember(payer.id)) : null;
    if (known?.ok === false) {
      return page(
        <Paper>
          <ErrorState problem={known.problem} />
        </Paper>,
      );
    }
    const employers =
      known === null && canAnywhere(holder, EMPLOYER_VIEW)
        ? await load(registeredEmployerOptions())
        : null;
    return page(
      <PageStack>
        {employers?.ok === false && (
          <Alert severity="warning">
            The employers couldn’t be read, so money from one can’t be recorded now. Reload the page
            to try again.
          </Alert>
        )}
        <SectionCard
          title="The money"
          actions={
            known && (
              <Link component={NextLink} href={RECEIVE_PATH} variant="body2">
                Somebody else paid
              </Link>
            )
          }
        >
          <StartReceivingForm
            // The form keeps what was typed for one payer only.
            key={known?.value.id}
            payerId={known?.value.id}
            accounts={accounts.value}
            employers={employers?.ok ? employers.value.options : null}
            employersHelp={
              employers?.ok && employers.value.capped
                ? 'Only the first 500 employers are listed.'
                : undefined
            }
            currencyCode={currencyCode}
            defaults={{ accountId: chosen ? accountId : '', amount }}
            contextOrganisationId={contextOrganisationId}
          />
        </SectionCard>
      </PageStack>,
      known ? payerLine(known.value) : undefined,
    );
  }

  const [account, member, employer, read, today, branches] = await Promise.all([
    load(getAccount(accountId)),
    payer.from === 'member' ? load(getMember(payer.id)) : null,
    payer.from === 'employer' ? load(getEmployer(payer.id)) : null,
    payer.from === 'member' ? load(getObligations(payer.id, amount)) : null,
    businessToday(),
    getBranchIndex(),
  ]);
  const failed = [account, member, employer, read].find((one) => one !== null && !one.ok);
  if (failed || !account.ok) {
    return page(
      <Paper>{failed && <ErrorState problem={explainObligations(failed.problem)} />}</Paper>,
    );
  }
  const { branchId, name } = account.value;
  const obligations = read?.ok ? read.value : null;
  const branchLabel = (id: string) => branches.get(id)?.name ?? `Branch ${shortId(id)}`;
  const who = member?.ok
    ? payerLine(member.value)
    : employer?.ok
      ? employer.value.name
      : 'Nobody known yet';
  return page(
    <PageStack>
      {obligations !== null && !reachesBranches(holder, branchId, branchesPaid(obligations)) && (
        <Alert severity="warning">
          Part of this goes to another branch, and your role doesn’t let you pass money on to it.
          Change the split, or ask a colleague who may.
        </Alert>
      )}
      <SectionCard
        title={formatCash(amount, currencyCode)}
        description={
          payer.from === 'member'
            ? 'Nothing is recorded until you record the money.'
            : payer.from === 'employer'
              ? 'It waits for the employer’s list, which says whose deductions it is.'
              : 'It waits as unidentified until somebody finds out whose it is.'
        }
        actions={
          <Link
            component={NextLink}
            href={`${RECEIVE_PATH}${toQueryString({
              ...{ account: accountId, amount: '' },
              ...(payer.from === 'member' && { from: 'member', id: payer.id }),
            })}`}
            variant="body2"
          >
            {payer.from === 'member' ? 'Change the amount' : 'Change the amount or payer'}
          </Link>
        }
      >
        <ReceiveForm
          key={query.toString()}
          accountId={accountId}
          payer={payer}
          amount={amount}
          currencyCode={currencyCode}
          today={today}
          read={obligations}
          rows={obligations === null ? [] : obligationRows(obligations, branchId, branchLabel)}
          contextOrganisationId={contextOrganisationId}
        />
      </SectionCard>
    </PageStack>,
    `${who} · into ${name}`,
  );
}
