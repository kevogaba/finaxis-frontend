import { DescriptionList } from '@/components/data-display/description-list';
import { formatMoney } from '../../products/deposit-product-rules';
import type { WithdrawalOutlook } from '../withdrawal-contract';

/** What bounds a withdrawal of this account today. */
export function WithdrawalFacts({ outlook }: { outlook: WithdrawalOutlook }) {
  const { currencyCode, minimumBalance, charge, monthlyLimit, madeThisMonth } = outlook;
  const money = (amount: string) => formatMoney(amount, currencyCode);
  return (
    <DescriptionList
      items={[
        { label: 'Balance', value: money(outlook.balance) },
        { label: 'Can be taken out now', value: money(outlook.maximum) },
        ...(minimumBalance === null
          ? []
          : [{ label: 'Has to stay in the account', value: money(minimumBalance) }]),
        ...(charge === null ? [] : [{ label: 'Charge for each withdrawal', value: money(charge) }]),
        ...(monthlyLimit === null
          ? []
          : [
              {
                label: 'Withdrawals this month',
                value: `${String(madeThisMonth)} of ${String(monthlyLimit)}`,
              },
            ]),
      ]}
    />
  );
}
