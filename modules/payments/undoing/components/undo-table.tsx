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
import type { Receipt } from '../../receipts/receipt-contract';
import { CHANNEL_LABELS, receiptPath } from '../../receipts/receipt-rules';
import { formatCash } from '../../tills/till-rules';
import type { UndoRequest } from '../undo-contract';
import { UNDO_TONES, undoLabel } from '../undo-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What was asked to be undone, the newest first. Each opens the receipt, where it is decided. */
export function UndoTable({
  requests,
  receipts,
  members,
  person,
  timeZone,
}: {
  requests: readonly UndoRequest[];
  receipts: ReadonlyMap<string, Receipt>;
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  person: (id: string) => string;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Undo requests table">
      <Table aria-label="Undo requests" sx={{ minWidth: 900 }}>
        <TableHead>
          <TableRow>
            <TableCell>Receipt</TableCell>
            <TableCell>Member</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>What went wrong</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {requests.map((request) => {
            const { date, time } = formatInstant(request.requestedAt, timeZone);
            const receipt = receipts.get(request.receiptId);
            const memberId = receipt?.memberId ?? null;
            const member = memberId === null ? undefined : members.get(memberId);
            return (
              <TableRow key={request.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={receiptPath(request.receiptId)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {receipt?.number ?? `Receipt ${shortId(request.receiptId)}`}
                    <LinkPendingIndicator />
                  </Link>
                  {receipt && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {CHANNEL_LABELS[receipt.channel]}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  {member?.displayName ??
                    (memberId === null ? 'No member' : `Member ${shortId(memberId)}`)}
                  {member?.memberNumber && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {member.memberNumber}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {receipt ? formatCash(receipt.amount, receipt.currencyCode) : 'Not read'}
                </TableCell>
                <TableCell sx={{ maxWidth: 320, overflowWrap: 'anywhere' }}>
                  {request.requestReason}
                </TableCell>
                <TableCell>
                  {person(request.requestedBy)}
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {date} · {time}
                  </Typography>
                </TableCell>
                <TableCell>
                  <StatusChip
                    value={request.status}
                    label={undoLabel(request)}
                    tone={UNDO_TONES[request.status]}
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
