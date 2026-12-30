import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatInstant, shortId } from '@/lib/format';
import type { PaymentApproval } from '../approval-contract';
import { approvalAmount, describePaymentApproval, waitedFor } from '../approval-rules';

interface PaymentApprovalTableProps {
  approvals: readonly PaymentApproval[];
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  employers: ReadonlyMap<string, string>;
  branchLabel: (id: string) => string;
  person: (id: string) => string;
  timeZone: string;
  now: Date;
}

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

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
    <TableContainer tabIndex={0} role="region" aria-label="Payment approvals table">
      <Table aria-label="Waiting for a decision" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>What</TableCell>
            <TableCell>About</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Waiting</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {approvals.map((approval) => {
            const { kind, href } = describePaymentApproval(approval);
            const { date, time } = formatInstant(approval.requestedAt, timeZone);
            const [first, ...rest] = about(approval);
            return (
              <TableRow key={`${approval.type}-${approval.recordId}`}>
                <TableCell component="th" scope="row">
                  {href === null ? (
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {kind}
                    </Typography>
                  ) : (
                    <Link component={NextLink} href={href} variant="body2" sx={{ fontWeight: 700 }}>
                      {kind}
                      <LinkPendingIndicator />
                    </Link>
                  )}
                </TableCell>
                <TableCell sx={{ overflowWrap: 'anywhere', minWidth: 220 }}>
                  {first}
                  {rest.length > 0 && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {rest.join(' · ')}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={NUMERIC}>{approvalAmount(approval)}</TableCell>
                <TableCell>
                  {approval.requestedBy === null ? 'Not recorded' : person(approval.requestedBy)}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {waitedFor(approval.requestedAt, now)}
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {date} · {time}
                  </Typography>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
