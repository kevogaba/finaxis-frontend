import type { Metadata } from 'next';
import { offsetLoanText } from '@/modules/lending/offsets/offset-rules';
import { offsetLoans } from '@/modules/lending/offsets/offset-service';
import { formatShareAmount } from '@/modules/shares/products/share-product-rules';
import { ShareRequestList } from '@/modules/shares/requests/components/share-request-list';
import { readRequestList, type RequestListProps } from '@/modules/shares/requests/request-page';
import {
  OFFSET_KIND_LABELS,
  offsetPath,
  OFFSETS_PATH,
} from '@/modules/shares/requests/request-rules';
import { listShareOffsets } from '@/modules/shares/requests/request-service';

export const metadata: Metadata = { title: 'Shares used to pay loans' };

/** Shares asked to pay a member's loan. */
export default async function ShareOffsetsPage(props: RequestListProps) {
  const list = await readRequestList(props, OFFSETS_PATH, listShareOffsets, ({ memberId }) => [
    memberId,
  ]);
  if (list === null) return null;
  const loans = await offsetLoans(
    list.items.map(({ loanReference }) => loanReference),
    list.holder,
  );
  return (
    <ShareRequestList
      {...list.shared}
      title="Loan offsets"
      one="loan offset"
      accountHeading="Account"
      columns={[{ label: 'Loan' }, { label: 'Why' }, { label: 'Amount', numeric: true }]}
      rows={list.items.map((offset) => ({
        request: offset,
        href: offsetPath(offset.id),
        accountNumber: offset.accountNumber,
        member: list.member(offset.memberId),
        cells: [
          offsetLoanText(offset.loanReference, loans.get(offset.loanReference)),
          OFFSET_KIND_LABELS[offset.kind],
          formatShareAmount(offset.amount, offset.currencyCode),
        ],
      }))}
    />
  );
}
