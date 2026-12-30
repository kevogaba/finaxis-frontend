import type { Metadata } from 'next';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { fromWireDate, toWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { TermForm } from '@/modules/deposits/terms/components/term-form';
import { termPage } from '@/modules/deposits/terms/term-page';
import { MODE_LABELS } from '@/modules/deposits/terms/term-rules';
import { otherSavings } from '@/modules/deposits/terms/term-service';
import { accountLabel } from '@/modules/deposits/transfers/transfer-rules';
import { daysAfter } from '@/modules/deposits/withdrawals/withdrawal-rules';
import { getWithdrawalOutlook, signersOf } from '@/modules/deposits/withdrawals/withdrawal-service';

const TITLE = 'What happens at the end';
export const metadata: Metadata = { title: TITLE };

/** Says what becomes of a running deposit's money, which is also how a call deposit is asked back. */
export default async function TermEndPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const read = await termPage(params, TITLE, false);
  if (!read.ok) return read.page;
  const { account, term, mode } = read;
  if (term === null || mode === 'place') return null; // the page above answered
  const [others, outlook] = await Promise.all([
    load(otherSavings(account)),
    load(getWithdrawalOutlook(account.id)),
  ]);
  if (!others.ok) return read.page(<ErrorState problem={others.problem} />);
  if (!outlook.ok) return read.page(<ErrorState problem={outlook.problem} />);
  // The business date, which a reader who may not view it still gets from the outlook.
  const today = fromWireDate(outlook.value.asOf);
  const signers = await signersOf(account.memberId, outlook.value);
  const day = (iso: string) => formatBusinessDate(toWireDate(iso), 'short');
  const endsOn =
    term.endsOn === null ? daysAfter(today, term.noticeDays ?? 0) : fromWireDate(term.endsOn);
  return read.page(
    <SectionCard
      title={mode === 'call' ? 'The money back' : `On ${day(endsOn)}`}
      description={
        mode === 'call'
          ? `If the member asks today, ${formatMoney(term.principal, term.currencyCode)} and its interest are ready on ${day(endsOn)}.`
          : `This can be changed until the deposit ends. It holds ${formatMoney(term.principal, term.currencyCode)}.`
      }
    >
      <TermForm
        key={term.id}
        account={{ id: account.id, accountNumber: account.accountNumber }}
        limits={{
          mode,
          fixed: account.productType === 'FIXED',
          months: null,
          balance: account.balance,
          currencyCode: account.currencyCode,
          sources: [],
          requiredSignatories: outlook.value.requiredSignatories,
        }}
        targets={others.value.accounts.map((each) => ({ id: each.id, label: accountLabel(each) }))}
        signers={signers}
        now={{ instruction: term.instruction, to: term.transferTo }}
        rates={null}
        noticeDays={term.noticeDays}
        today={today}
        contextOrganisationId={read.contextOrganisationId}
      />
    </SectionCard>,
    mode === 'call' ? MODE_LABELS.call : TITLE,
  );
}
