import type { Metadata } from 'next';
import { formatBusinessDate, shortId } from '@/lib/format';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { movementReference } from '@/modules/shares/accounts/share-account-rules';
import { formatShareAmount } from '@/modules/shares/products/share-product-rules';
import {
  AccountLink,
  ShareRequestRecord,
} from '@/modules/shares/requests/components/share-request-record';
import { readRequest } from '@/modules/shares/requests/request-record';
import { reversalActs, REVERSALS_PATH } from '@/modules/shares/requests/request-rules';
import {
  getShareReversal,
  readRequestSwitch,
  reversedPayment,
} from '@/modules/shares/requests/request-service';

export const metadata: Metadata = { title: 'Share payment reversal' };

interface ShareReversalPageProps {
  params: Promise<{ reversalId: string }>;
}

export default async function ShareReversalPage({ params }: ShareReversalPageProps) {
  const { reversalId } = await params;
  const read = await readRequest(reversalId, 'Payment reversal', getShareReversal);
  if ('failure' in read) return read.failure;
  const { request: reversal, holder, caller } = read;
  const [members, payment, secondPerson] = await Promise.all([
    readMembers([reversal.memberId], holder),
    reversedPayment(reversal.accountId, reversal.movementId),
    readRequestSwitch('share_reversals', reversal, caller.userId, holder),
  ]);
  const member =
    members.get(reversal.memberId)?.displayName ?? `Member ${shortId(reversal.memberId)}`;
  const amount = payment && formatShareAmount(payment.amount, payment.currencyCode);
  return (
    <ShareRequestRecord
      {...read}
      kind="reversal"
      back={{ href: REVERSALS_PATH, label: 'Back to reversals' }}
      title={amount === null ? 'Reversal of a payment' : `Reversal of ${amount}`}
      subtitle={member}
      decision={reversalActs(reversal, caller, secondPerson, payment?.createdBy ?? null)}
      effect={`${amount ?? 'The payment'} comes off account ${reversal.accountNumber} straight away. The receipt number can’t be used again.`}
      items={[
        {
          label: 'Account',
          value: <AccountLink id={reversal.accountId} number={reversal.accountNumber} />,
        },
        { label: 'Member', value: member },
        ...(payment
          ? [
              { label: 'Payment', value: amount },
              { label: 'Receipt number', value: movementReference(payment) ?? '—' },
              { label: 'Paid on', value: formatBusinessDate(payment.valueDate, 'short') },
            ]
          : [{ label: 'Payment', value: 'Open the account to see it.' }]),
      ]}
    />
  );
}
