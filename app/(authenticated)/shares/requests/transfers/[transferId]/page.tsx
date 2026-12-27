import type { Metadata } from 'next';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { formatBusinessDate, shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { getShareAccount } from '@/modules/shares/accounts/share-account-service';
import { formatShareAmount } from '@/modules/shares/products/share-product-rules';
import {
  AccountLink,
  ShareRequestRecord,
} from '@/modules/shares/requests/components/share-request-record';
import { TransferHoldingsTable } from '@/modules/shares/requests/components/transfer-holdings-table';
import { readRequest } from '@/modules/shares/requests/request-record';
import {
  afterTransfer,
  REQUESTS_PATH,
  transferActs,
} from '@/modules/shares/requests/request-rules';
import {
  accountForProduct,
  getShareTransfer,
  readRequestSwitch,
} from '@/modules/shares/requests/request-service';

/** Never a member's name: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Share transfer' };

interface ShareTransferPageProps {
  params: Promise<{ transferId: string }>;
}

export default async function ShareTransferPage({ params }: ShareTransferPageProps) {
  const { transferId } = await params;
  const read = await readRequest(transferId, 'Share transfer', getShareTransfer);
  if ('failure' in read) return read.failure;
  const { request: transfer, holder, caller, branchName } = read;
  const pending = transfer.status === 'PENDING';
  const [members, from, secondPerson] = await Promise.all([
    readMembers([transfer.fromMemberId, transfer.toMemberId], holder),
    load(getShareAccount(transfer.fromAccountId)),
    readRequestSwitch('share_transfers', transfer, caller.userId, holder),
  ]);
  const giving = from.ok ? from.value : null;
  const receiver = members.get(transfer.toMemberId);
  const receiving =
    pending && giving
      ? await accountForProduct(transfer.toMemberId, giving.productId, holder)
      : undefined;
  // A first transfer opens the account in the receiver's home branch.
  const receivingBranchId = receiving === null ? receiver?.homeBranchId : receiving?.branchId;
  const named = (id: string) => members.get(id)?.displayName ?? `Member ${shortId(id)}`;
  const amount = formatShareAmount(transfer.amount, transfer.currencyCode);
  const giver = named(transfer.fromMemberId);
  const taker = named(transfer.toMemberId);
  const branches =
    receivingBranchId === undefined
      ? null
      : await resolveBranchNames([receivingBranchId], read.profile);
  const receives = receiving === undefined ? null : (receiving?.paidAmount ?? '0');
  const after = giving
    ? afterTransfer(giving.paidAmount, receives ?? '0', transfer.amount, transfer.currencyCode)
    : null;
  return (
    <ShareRequestRecord
      {...read}
      kind="transfer"
      back={{ href: REQUESTS_PATH, label: 'Back to transfers' }}
      title={`Transfer of ${amount}`}
      subtitle={`${giver} to ${taker}`}
      decision={transferActs(transfer, caller, secondPerson, {
        branchId: receivingBranchId,
        memberStatus: receiver?.status,
      })}
      effect={`${amount} moves from ${giver} to ${taker} straight away.`}
      items={[
        {
          label: 'From account',
          value: <AccountLink id={transfer.fromAccountId} number={transfer.fromAccountNumber} />,
        },
        { label: 'Given by', value: giver },
        { label: 'Received by', value: taker },
        { label: 'Amount', value: amount },
        ...(transfer.minuteReference === null
          ? []
          : [{ label: 'Committee minute', value: transfer.minuteReference }]),
        ...(transfer.committeeMetOn === null
          ? []
          : [
              {
                label: 'Committee met on',
                value: formatBusinessDate(transfer.committeeMetOn, 'short'),
              },
            ]),
      ]}
    >
      {pending && after === null && (
        <SectionCard title="Holdings" description="In this product, now and once it is approved.">
          <EmptyState
            title="Holdings can't be shown"
            description="We couldn't read the account above. Try again."
          />
        </SectionCard>
      )}
      {pending && after && giving && (
        <SectionCard
          title="Holdings"
          description={
            receives === null
              ? 'In this product, now and once it is approved. The member receiving may hold these shares at a branch you can’t view.'
              : 'In this product, now and once it is approved.'
          }
        >
          <TransferHoldingsTable
            rows={[
              {
                side: 'Gives',
                member: giver,
                branch: branchName,
                now: formatShareAmount(giving.paidAmount, transfer.currencyCode),
                after: after.from,
              },
              {
                side: 'Receives',
                member: taker,
                branch:
                  receivingBranchId === undefined
                    ? 'Not known'
                    : (branches?.get(receivingBranchId) ?? `Branch ${shortId(receivingBranchId)}`),
                now:
                  receives === null
                    ? 'Not known'
                    : formatShareAmount(receives, transfer.currencyCode),
                after: receives === null ? 'Not known' : after.to,
              },
            ]}
          />
        </SectionCard>
      )}
    </ShareRequestRecord>
  );
}
