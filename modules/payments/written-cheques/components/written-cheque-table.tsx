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
import { formatBusinessDate, shortId } from '@/lib/format';
import { formatCash } from '../../tills/till-rules';
import { payoutPath } from '../../payouts/payout-rules';
import type { WrittenCheque } from '../written-cheque-contract';
import { WRITTEN_STATUS_LABELS, WRITTEN_TONES, writtenChequePath } from '../written-cheque-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** The cheques the institution wrote, the newest first. */
export function WrittenChequeTable({
  cheques,
  members,
}: {
  cheques: readonly WrittenCheque[];
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Cheques written table">
      <Table aria-label="Cheques written" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Cheque</TableCell>
            <TableCell>Member</TableCell>
            <TableCell>For payout</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Written</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {cheques.map((cheque) => {
            const member = members.get(cheque.memberId);
            return (
              <TableRow key={cheque.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={writtenChequePath(cheque.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {cheque.chequeNumber}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>
                  {member?.displayName ?? `Member ${shortId(cheque.memberId)}`}
                  {member?.memberNumber && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {member.memberNumber}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <Link component={NextLink} href={payoutPath(cheque.payoutId)} variant="body2">
                    {cheque.payoutNumber}
                  </Link>
                </TableCell>
                <TableCell sx={NUMERIC}>{formatCash(cheque.amount, cheque.currencyCode)}</TableCell>
                <TableCell>{formatBusinessDate(cheque.writtenOn, 'short')}</TableCell>
                <TableCell>
                  <StatusChip
                    value={cheque.status}
                    label={WRITTEN_STATUS_LABELS[cheque.status]}
                    tone={WRITTEN_TONES[cheque.status]}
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
