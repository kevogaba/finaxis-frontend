import type { Metadata } from 'next';
import { ShareRequestList } from '@/modules/shares/requests/components/share-request-list';
import { readRequestList, type RequestListProps } from '@/modules/shares/requests/request-page';
import { reversalPath, REVERSALS_PATH } from '@/modules/shares/requests/request-rules';
import { listShareReversals } from '@/modules/shares/requests/request-service';

export const metadata: Metadata = { title: 'Share payment reversals' };

/** Payments somebody asked to undo. The platform's list carries no amount (SG-8). */
export default async function ShareReversalsPage(props: RequestListProps) {
  const list = await readRequestList(props, REVERSALS_PATH, listShareReversals, ({ memberId }) => [
    memberId,
  ]);
  if (list === null) return null;
  return (
    <ShareRequestList
      {...list.shared}
      title="Reversals"
      one="reversal"
      accountHeading="Account"
      columns={[{ label: 'Why' }]}
      rows={list.items.map((reversal) => ({
        request: reversal,
        href: reversalPath(reversal.id),
        accountNumber: reversal.accountNumber,
        member: list.member(reversal.memberId),
        cells: [reversal.reason],
      }))}
    />
  );
}
