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
import type { Payout } from '../payout-contract';
import {
  PAYOUT_CHANNEL_LABELS,
  PAYOUT_LABELS,
  PAYOUT_TONES,
  payoutPath,
  payoutSource,
} from '../payout-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** Money owed to members, the newest first. Without `members` they are one member's. */
export function PayoutTable({
  payouts,
  members,
  timeZone,
}: {
  payouts: readonly Payout[];
  members?: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Payouts table">
      <Table aria-label="Payouts" sx={{ minWidth: members ? 900 : 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Payout</TableCell>
            {members && <TableCell>Member</TableCell>}
            <TableCell>For</TableCell>
            <TableCell>Paid by</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Asked for</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {payouts.map((payout) => {
            const member = members?.get(payout.memberId);
            return (
              <TableRow key={payout.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={payoutPath(payout.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {payout.number}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                {members && (
                  <TableCell>
                    {member?.displayName ?? `Member ${shortId(payout.memberId)}`}
                    {member?.memberNumber && (
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        {member.memberNumber}
                      </Typography>
                    )}
                  </TableCell>
                )}
                <TableCell>{payoutSource(payout.sourceModule)}</TableCell>
                <TableCell>{PAYOUT_CHANNEL_LABELS[payout.channel]}</TableCell>
                <TableCell sx={NUMERIC}>{formatCash(payout.amount, payout.currencyCode)}</TableCell>
                <TableCell>{formatInstant(payout.requestedAt, timeZone).date}</TableCell>
                <TableCell>
                  <StatusChip
                    value={payout.status}
                    label={PAYOUT_LABELS[payout.status]}
                    tone={PAYOUT_TONES[payout.status]}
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
