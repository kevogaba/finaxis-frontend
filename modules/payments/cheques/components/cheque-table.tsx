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
import type { ReceivedCheque } from '../cheque-contract';
import { CHEQUE_STATUS_LABELS, CHEQUE_TONES, chequePath } from '../cheque-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** The cheques members paid with, the newest first. */
export function ChequeTable({
  cheques,
  members,
  timeZone,
}: {
  cheques: readonly ReceivedCheque[];
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Cheques received table">
      <Table aria-label="Cheques received" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Cheque</TableCell>
            <TableCell>Member</TableCell>
            <TableCell>Bank code</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Received</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {cheques.map((cheque) => {
            const member = cheque.memberId === null ? undefined : members.get(cheque.memberId);
            return (
              <TableRow key={cheque.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={chequePath(cheque.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {cheque.chequeNumber}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>
                  {member?.displayName ??
                    (cheque.memberId === null
                      ? 'Nobody known'
                      : `Member ${shortId(cheque.memberId)}`)}
                  {member?.memberNumber && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {member.memberNumber}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{cheque.bankCode ?? 'Not recorded'}</TableCell>
                <TableCell sx={NUMERIC}>{formatCash(cheque.amount, cheque.currencyCode)}</TableCell>
                <TableCell>{formatInstant(cheque.recordedAt, timeZone).date}</TableCell>
                <TableCell>
                  <StatusChip
                    value={cheque.status}
                    label={CHEQUE_STATUS_LABELS[cheque.status]}
                    tone={CHEQUE_TONES[cheque.status]}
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
