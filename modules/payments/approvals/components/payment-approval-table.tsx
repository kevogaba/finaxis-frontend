import { ApprovalTable } from '@/components/data-display/approval-table';
import { shortId } from '@/lib/format';
import type { PaymentApproval } from '../approval-contract';
import { approvalAmount, describePaymentApproval } from '../approval-rules';

interface PaymentApprovalTableProps {
  approvals: readonly PaymentApproval[];
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  employers: ReadonlyMap<string, string>;
  branchLabel: (id: string) => string;
  person: (id: string) => string;
  timeZone: string;
  now: Date;
}

/** What waits for a decision, each row opening the page it is decided on. */
export function PaymentApprovalTable({
  approvals,
  members,
  employers,
  branchLabel,
  person,
  timeZone,
  now,
}: PaymentApprovalTableProps) {
  /** The institution's own name for it, whose it is, and where, whichever there are. */
  const about = ({ label, memberId, employerId, branchId }: PaymentApproval): string[] => {
    const member = memberId === null ? undefined : members.get(memberId);
    return [
      label,
      memberId === null
        ? null
        : member === undefined
          ? `Member ${shortId(memberId)}`
          : [member.displayName, member.memberNumber].filter(Boolean).join(', '),
      employerId && (employers.get(employerId) ?? `Employer ${shortId(employerId)}`),
      branchId && branchLabel(branchId),
    ].filter((line): line is string => typeof line === 'string');
  };
  return (
    <ApprovalTable
      label="Payment approvals table"
      rows={approvals.map((approval) => ({
        key: `${approval.type}-${approval.recordId}`,
        ...describePaymentApproval(approval),
        about: about(approval),
        amount: approvalAmount(approval),
        askedBy: approval.requestedBy === null ? 'Not recorded' : person(approval.requestedBy),
        requestedAt: approval.requestedAt,
      }))}
      timeZone={timeZone}
      now={now}
    />
  );
}
