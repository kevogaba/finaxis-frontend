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
import type { DepositAccount } from '../../accounts/deposit-account-contract';
import { NUMERIC } from '../../accounts/components/deposit-account-table';
import { formatMoney } from '../../products/deposit-product-rules';
import type { UnclaimedCase } from '../unclaimed-contract';
import {
  CASE_LABELS,
  CASE_TONES,
  caseNoticeOver,
  casePath,
  DESTINATION_LABELS,
} from '../unclaimed-rules';

/** One page of cases, the latest first. Server Component. */
export function UnclaimedTable({
  cases,
  accounts,
  members,
  today,
}: {
  cases: readonly UnclaimedCase[];
  /** By id; an account that couldn't be read shows no balance. */
  accounts: ReadonlyMap<string, DepositAccount>;
  members: ReadonlyMap<string, { displayName: string }>;
  /** ISO. */
  today: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Unclaimed savings table">
      <Table aria-label="Unclaimed savings" sx={{ minWidth: 900 }}>
        <TableHead>
          <TableRow>
            <TableCell>Account</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Unclaimed since</TableCell>
            <TableCell>Where it goes</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {cases.map((one) => {
            const account = accounts.get(one.accountId);
            // Once it left, the account is empty and the case says how much it was.
            const amount = one.amount ?? account?.balance;
            return (
              <TableRow key={one.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={casePath(one.id)}
                    variant="body2"
                    sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                  >
                    {one.accountNumber}
                    <LinkPendingIndicator />
                  </Link>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {members.get(one.memberId)?.displayName ?? `Member ${shortId(one.memberId)}`}
                  </Typography>
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {account && amount !== undefined
                    ? formatMoney(amount, account.currencyCode)
                    : '—'}
                </TableCell>
                <TableCell>{formatBusinessDate(one.presumedOn, 'short')}</TableCell>
                <TableCell>{DESTINATION_LABELS[one.destination]}</TableCell>
                <TableCell>
                  <StatusChip
                    value={one.status}
                    label={CASE_LABELS[one.status]}
                    tone={CASE_TONES[one.status]}
                  />
                  {one.status === 'NOTIFIED' && one.noticeEndsOn !== null && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {caseNoticeOver(one, today)
                        ? 'The days are over'
                        : `Until ${formatBusinessDate(one.noticeEndsOn, 'short')}`}
                    </Typography>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
