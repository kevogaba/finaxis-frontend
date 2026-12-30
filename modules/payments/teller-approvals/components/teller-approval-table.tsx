import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatInstant, shortId } from '@/lib/format';
import { formatCash } from '../../tills/till-rules';
import type { TellerApproval } from '../teller-approval-contract';
import {
  OPERATION_LABELS,
  TELLER_APPROVAL_LABELS,
  TELLER_APPROVAL_TONES,
  tellerApprovalPath,
} from '../teller-approval-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What tellers asked to do above their limit, the newest first. */
export function TellerApprovalTable({
  approvals,
  members,
  person,
  timeZone,
  label = 'Above a limit',
}: {
  approvals: readonly TellerApproval[];
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  person: (id: string) => string;
  timeZone: string;
  label?: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Asked</TableCell>
            <TableCell>What</TableCell>
            <TableCell>Member</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {approvals.map((approval) => {
            const { date, time } = formatInstant(approval.requestedAt, timeZone);
            const member = members.get(approval.memberId);
            return (
              <TableRow key={approval.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={tellerApprovalPath(approval.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {date} · {time}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>{OPERATION_LABELS[approval.operation]}</TableCell>
                <TableCell>
                  {member?.displayName ?? `Member ${shortId(approval.memberId)}`}
                  {member?.memberNumber && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {member.memberNumber}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {formatCash(approval.amount, approval.currencyCode)}
                </TableCell>
                <TableCell>{person(approval.requestedBy)}</TableCell>
                <TableCell>
                  <StatusChip
                    value={approval.status}
                    label={TELLER_APPROVAL_LABELS[approval.status]}
                    tone={TELLER_APPROVAL_TONES[approval.status]}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
