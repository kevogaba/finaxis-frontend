import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { isPositiveAmount } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { TermForm } from '@/modules/deposits/terms/components/term-form';
import { termPage } from '@/modules/deposits/terms/term-page';
import { placeTitle } from '@/modules/deposits/terms/term-rules';
import { otherSavings, rulesToday } from '@/modules/deposits/terms/term-service';
import { accountLabel } from '@/modules/deposits/transfers/transfer-rules';
import { takesFrom, TRANSFER } from '@/modules/deposits/withdrawals/withdrawal-rules';
import { getWithdrawalOutlook, signersOf } from '@/modules/deposits/withdrawals/withdrawal-service';

const TITLE = 'Place a deposit';
export const metadata: Metadata = { title: TITLE };

/** Starts a fixed or call deposit with the account's money, or with money of the member's other savings. */
export default async function PlaceTermPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const read = await termPage(params, TITLE, true);
  if (!read.ok) return read.page;
  const { account, holder } = read;
  const selected = await getCurrentContextProfile(); // cached
  const branchId = selected.kind === 'resolved' ? (selected.context.branch?.id ?? null) : null;
  const [others, rules, outlook] = await Promise.all([
    load(otherSavings(account)),
    rulesToday(account.productId, holder),
    load(getWithdrawalOutlook(account.id)),
  ]);
  if (!others.ok) return read.page(<ErrorState problem={others.problem} />);
  if (!outlook.ok) return read.page(<ErrorState problem={outlook.problem} />);
  const { accounts, more } = others.value;
  const { asOf, requiredSignatories } = outlook.value;
  const signers = await signersOf(account.memberId, outlook.value);
  const title = placeTitle(account.productType);
  // Money moves only out of an account of the selected branch.
  const usable = accounts.filter(
    ({ status, availableBalance }) => status === 'OPEN' && isPositiveAmount(availableBalance),
  );
  const near = usable.filter(
    (from) => takesFrom(holder, TRANSFER, branchId, from.branchId) === 'ready',
  );
  if (near.length === 0 && !isPositiveAmount(account.balance)) {
    return read.page(
      <Paper>
        <EmptyState
          title="There is no money to place"
          description={
            usable.length > 0
              ? 'This account is empty. To use the member’s other savings, select the branch they are kept at, with a role that lets you move money.'
              : 'This account is empty, and so are the member’s other savings. Take a payment into one of them first.'
          }
        />
      </Paper>,
      title,
    );
  }
  const savings = rules?.savings ?? null;
  const fixed = account.productType === 'FIXED';
  return read.page(
    <SectionCard
      title="Deposit"
      description={
        isPositiveAmount(account.balance)
          ? `This account holds ${formatMoney(account.balance, account.currencyCode)}, and all of it is placed.${more ? ' Not all of the member’s savings could be listed here.' : ''}`
          : 'This account is empty, so its money comes from another savings account of the member.'
      }
    >
      <TermForm
        key={account.id}
        account={{ id: account.id, accountNumber: account.accountNumber }}
        limits={{
          mode: 'place',
          fixed,
          months:
            savings?.termMonthsMin && savings.termMonthsMax
              ? { min: savings.termMonthsMin, max: savings.termMonthsMax }
              : null,
          balance: account.balance,
          currencyCode: account.currencyCode,
          sources: near.map((from) => ({
            id: from.id,
            label: accountLabel(from),
            free: from.availableBalance,
          })),
          requiredSignatories,
        }}
        targets={accounts.map((each) => ({ id: each.id, label: accountLabel(each) }))}
        signers={signers}
        rates={savings && rules && { ...savings, minimum: rules.minimumInterestBalance }}
        noticeDays={savings?.callNoticeDays ?? null}
        // The business date, which a reader who may not view it still gets from the outlook.
        today={fromWireDate(asOf)}
        contextOrganisationId={read.contextOrganisationId}
      />
    </SectionCard>,
    title,
  );
}
