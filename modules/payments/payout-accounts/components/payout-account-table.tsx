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
import type { PayoutAccount } from '../payout-account-contract';
import {
  accountTitle,
  PAYOUT_ACCOUNT_LABELS,
  PAYOUT_ACCOUNT_TONES,
  payoutAccountPath,
} from '../payout-account-rules';

const LABEL = 'Where members are paid';

/** Payout accounts, each opening its own page. `members` is left out on one member's record. */
export function PayoutAccountTable({
  accounts,
  members,
  person,
  timeZone,
}: {
  accounts: readonly PayoutAccount[];
  members?: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  person: (id: string) => string;
  timeZone: string;
}) {
  const label = members ? LABEL : 'Where the member is paid';
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth: members ? 860 : 680 }}>
        <TableHead>
          <TableRow>
            <TableCell>Account</TableCell>
            {members && <TableCell>Member</TableCell>}
            <TableCell>Used first</TableCell>
            <TableCell>Proposed by</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {accounts.map((account) => {
            const { date, time } = formatInstant(account.proposedAt, timeZone);
            const member = members?.get(account.memberId);
            return (
              <TableRow key={account.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={payoutAccountPath(account.memberId, account.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {accountTitle(account)}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                {members && (
                  <TableCell>
                    {member?.displayName ?? `Member ${shortId(account.memberId)}`}
                    {member?.memberNumber && (
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        {member.memberNumber}
                      </Typography>
                    )}
                  </TableCell>
                )}
                <TableCell>{account.preferred ? 'Yes' : 'No'}</TableCell>
                <TableCell>
                  {person(account.proposedBy)}
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {date} · {time}
                  </Typography>
                </TableCell>
                <TableCell>
                  <StatusChip
                    value={account.status}
                    label={PAYOUT_ACCOUNT_LABELS[account.status]}
                    tone={PAYOUT_ACCOUNT_TONES[account.status]}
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
