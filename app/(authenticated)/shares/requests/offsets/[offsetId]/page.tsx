import type { Metadata } from 'next';
import { formatBusinessDate, shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { OffsetLoan } from '@/modules/lending/offsets/components/offset-loan';
import { offsetEffect } from '@/modules/lending/offsets/offset-rules';
import { readOffsetApproval } from '@/modules/lending/offsets/offset-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { formatShareAmount } from '@/modules/shares/products/share-product-rules';
import {
  AccountLink,
  ShareRequestRecord,
} from '@/modules/shares/requests/components/share-request-record';
import { readRequest } from '@/modules/shares/requests/request-record';
import {
  OFFSET_KIND_LABELS,
  offsetActs,
  OFFSETS_PATH,
} from '@/modules/shares/requests/request-rules';
import { getShareOffset } from '@/modules/shares/requests/request-service';
import { SHARE_OFFSET_APPROVE } from '@/modules/shares/shares-permissions';

export const metadata: Metadata = { title: 'Loan offset' };

interface ShareOffsetPageProps {
  params: Promise<{ offsetId: string }>;
}

export default async function ShareOffsetPage({ params }: ShareOffsetPageProps) {
  const { offsetId } = await params;
  const read = await readRequest(
    offsetId,
    'Loan offset',
    getShareOffset,
    ({ approvingOfficers }) => approvingOfficers,
  );
  if ('failure' in read) return read.failure;
  const { request: offset, holder, caller, person, profile } = read;
  const [members, { loan, approval }] = await Promise.all([
    readMembers([offset.memberId], holder),
    readOffsetApproval(
      { reference: offset.loanReference, own: offset.askedBy === caller.userId },
      'share_offsets',
      {
        ...{ holder, code: SHARE_OFFSET_APPROVE, accountBranchId: offset.branchId },
        selectedBranchId: caller.selectedBranchId,
        nameBranch: async (id) =>
          (await resolveBranchNames([id], profile)).get(id) ?? `Branch ${shortId(id)}`,
      },
    ),
  ]);
  const member = members.get(offset.memberId)?.displayName ?? `Member ${shortId(offset.memberId)}`;
  const amount = formatShareAmount(offset.amount, offset.currencyCode);
  return (
    <ShareRequestRecord
      {...read}
      kind="offset"
      back={{ href: OFFSETS_PATH, label: 'Back to loan offsets' }}
      title={`Loan offset of ${amount}`}
      subtitle={member}
      decision={offsetActs(offset, caller, approval)}
      effect={offsetEffect(amount, offset.accountNumber, loan)}
      loanId={offset.loanReference}
      items={[
        {
          label: 'Account',
          value: <AccountLink id={offset.accountId} number={offset.accountNumber} />,
        },
        { label: 'Member', value: member },
        { label: 'Loan', value: <OffsetLoan reference={offset.loanReference} loan={loan} /> },
        { label: 'Grounds', value: OFFSET_KIND_LABELS[offset.kind] },
        { label: 'Amount', value: amount },
        { label: 'Member told on', value: formatBusinessDate(offset.noticeGivenOn, 'short') },
        {
          label: 'Officers who decided on it',
          value: offset.approvingOfficers.map(person).join(', ') || 'None named',
        },
      ]}
    />
  );
}
