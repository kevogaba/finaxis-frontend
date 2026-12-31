import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import type { Payout } from '@/modules/payments/payouts/payout-contract';
import { PAYOUT_CHANNEL_LABELS } from '@/modules/payments/payouts/payout-rules';
import { NUMERIC } from '../../accounts/components/deposit-account-table';
import { formatMoney } from '../../products/deposit-product-rules';
import type { Withdrawal } from '../withdrawal-contract';
import {
  noticeIsOver,
  whereItIs,
  WITHDRAWAL_LABELS,
  WITHDRAWAL_TONES,
  withdrawalPath,
} from '../withdrawal-rules';

interface TableProps {
  withdrawals: readonly Withdrawal[];
  /** Names by member id; one the reader can't open shows a short id. */
  members: ReadonlyMap<string, { displayName: string }>;
}

const nameOf = (members: TableProps['members'], memberId: string) =>
  members.get(memberId)?.displayName ?? `Member ${shortId(memberId)}`;

function RecordLink({ id, children }: { id: string; children: string }) {
  return (
    <Link
      component={NextLink}
      href={withdrawalPath(id)}
      variant="body2"
      sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
    >
      {children}
      <LinkPendingIndicator />
    </Link>
  );
}

/** One page of withdrawals, the latest first. Server Component. */
export function WithdrawalTable({
  withdrawals,
  members,
  payouts,
  timeZone,
}: TableProps & { payouts: ReadonlyMap<string, Payout>; timeZone: string }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Withdrawals table">
      <Table aria-label="Withdrawals" sx={{ minWidth: 900 }}>
        <TableHead>
          <TableRow>
            <TableCell>Asked</TableCell>
            <TableCell>Member</TableCell>
            <TableCell>Account</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>How</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Where it is</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {withdrawals.map((one) => {
            const { date, time } = formatInstant(one.requestedAt, timeZone);
            const payout = one.payoutId === null ? null : (payouts.get(one.payoutId) ?? null);
            return (
              <TableRow key={one.id}>
                <TableCell component="th" scope="row">
                  <RecordLink id={one.id}>{`${date} · ${time}`}</RecordLink>
                </TableCell>
                <TableCell>{nameOf(members, one.memberId)}</TableCell>
                <TableCell>{one.accountNumber}</TableCell>
                <TableCell sx={NUMERIC}>{formatMoney(one.amount, one.currencyCode)}</TableCell>
                <TableCell>
                  {one.channel === null ? '—' : PAYOUT_CHANNEL_LABELS[one.channel]}
                </TableCell>
                <TableCell>
                  <StatusChip
                    value={one.status}
                    label={WITHDRAWAL_LABELS[one.status]}
                    tone={WITHDRAWAL_TONES[one.status]}
                  />
                </TableCell>
                <TableCell>{whereItIs(one, payout) ?? '—'}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** One page of the notices that wait. Server Component. */
export function NoticeTable({ withdrawals, members, today }: TableProps & { today: string }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Notices table">
      <Table aria-label="Notices" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Notice given</TableCell>
            <TableCell>Member</TableCell>
            <TableCell>Account</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Can be paid from</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {withdrawals.map((one) => (
            <TableRow key={one.id}>
              <TableCell component="th" scope="row">
                <RecordLink id={one.id}>
                  {one.noticeGivenOn === null
                    ? 'Open'
                    : formatBusinessDate(one.noticeGivenOn, 'short')}
                </RecordLink>
              </TableCell>
              <TableCell>{nameOf(members, one.memberId)}</TableCell>
              <TableCell>{one.accountNumber}</TableCell>
              <TableCell sx={NUMERIC}>{formatMoney(one.amount, one.currencyCode)}</TableCell>
              <TableCell>
                {one.availableOn !== null && formatBusinessDate(one.availableOn, 'short')}{' '}
                {noticeIsOver(one, today) && (
                  <StatusChip value="READY" label="Ready" tone="success" />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
