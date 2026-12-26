import type { Metadata } from 'next';
import { formatShareAmount } from '@/modules/shares/products/share-product-rules';
import { ShareRequestList } from '@/modules/shares/requests/components/share-request-list';
import { readRequestList, type RequestListProps } from '@/modules/shares/requests/request-page';
import { REQUESTS_PATH, transferPath } from '@/modules/shares/requests/request-rules';
import { listShareTransfers } from '@/modules/shares/requests/request-service';

export const metadata: Metadata = { title: 'Share transfers' };

/** Shares one member asked to give to another. */
export default async function ShareTransfersPage(props: RequestListProps) {
  const list = await readRequestList(
    props,
    REQUESTS_PATH,
    listShareTransfers,
    ({ fromMemberId, toMemberId }) => [fromMemberId, toMemberId],
  );
  if (list === null) return null;
  return (
    <ShareRequestList
      {...list.shared}
      title="Transfers"
      one="transfer"
      accountHeading="From"
      columns={[{ label: 'To' }, { label: 'Amount', numeric: true }]}
      rows={list.items.map((transfer) => ({
        request: transfer,
        href: transferPath(transfer.id),
        accountNumber: transfer.fromAccountNumber,
        member: list.member(transfer.fromMemberId),
        cells: [
          list.member(transfer.toMemberId),
          formatShareAmount(transfer.amount, transfer.currencyCode),
        ],
      }))}
    />
  );
}
