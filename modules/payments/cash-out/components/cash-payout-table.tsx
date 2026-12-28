import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatInstant, shortId } from '@/lib/format';
import type { Payout } from '../../payouts/payout-contract';
import { payoutSource } from '../../payouts/payout-rules';
import { formatCash } from '../../tills/till-rules';
import { payCashPath } from '../cash-out-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What a teller can pay in cash, each opening the page that pays it. Savings are dated by when they
 * were asked for, because nobody approves them. */
export function CashPayoutTable({
  payouts,
  members,
  timeZone,
  savings = false,
}: {
  payouts: readonly Payout[];
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  timeZone: string;
  savings?: boolean;
}) {
  const label = savings ? 'Savings to be paid in cash' : 'To be paid in cash';
  const dated = ({ requestedAt, decidedAt }: Payout) => (savings ? requestedAt : decidedAt);
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>For</TableCell>
            <TableCell>Payout</TableCell>
            <TableCell>{savings ? 'Asked for' : 'Approved'}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {payouts.map((payout) => {
            const member = members.get(payout.memberId);
            const at = dated(payout);
            return (
              <TableRow key={payout.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={payCashPath(payout.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {member?.displayName ?? `Member ${shortId(payout.memberId)}`}
                    <LinkPendingIndicator />
                  </Link>
                  {member?.memberNumber && ` · ${member.memberNumber}`}
                </TableCell>
                <TableCell sx={NUMERIC}>{formatCash(payout.amount, payout.currencyCode)}</TableCell>
                <TableCell>{payoutSource(payout.sourceModule)}</TableCell>
                <TableCell>{payout.number}</TableCell>
                <TableCell>{at === null ? '—' : formatInstant(at, timeZone).date}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
