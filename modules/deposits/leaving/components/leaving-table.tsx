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
import type { Loan } from '@/modules/lending/loans/loan-contract';
import { offsetLoanText } from '@/modules/lending/offsets/offset-rules';
import { memberPayoutsPath } from '@/modules/payments/payouts/payout-rules';
import { NUMERIC } from '../../accounts/components/deposit-account-table';
import { accountPath } from '../../accounts/deposit-account-rules';
import type { DepositFamily } from '../../families';
import { formatMoney } from '../../products/deposit-product-rules';
import type { DepositOffset, Refund } from '../leaving-contract';
import { OFFSET_LABELS, offsetPath, payAgain, REFUND_LABELS, REFUND_TONES } from '../leaving-rules';
import { PayAgainButton } from './pay-again-button';

interface TableProps {
  family: DepositFamily;
  /** Names by member id; one the reader can't open shows a short id. */
  members: ReadonlyMap<string, { displayName: string }>;
  timeZone: string;
}

const nameOf = (members: TableProps['members'], memberId: string) =>
  members.get(memberId)?.displayName ?? `Member ${shortId(memberId)}`;

/** One page of what leavers were paid back, the latest first. Server Component. */
export function RefundTable({
  family,
  members,
  timeZone,
  refunds,
  nominees,
  branchName,
  opensPayouts,
  acts,
  contextOrganisationId,
}: TableProps & {
  refunds: readonly Refund[];
  /** Names of nominees by their id. */
  nominees: ReadonlyMap<string, string>;
  branchName: (branchId: string) => string;
  opensPayouts: boolean;
  acts: (refund: Refund) => ReturnType<typeof payAgain>;
  contextOrganisationId: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Refunds table">
      <Table aria-label="Refunds" sx={{ minWidth: 880 }}>
        <TableHead>
          <TableRow>
            <TableCell>Account</TableCell>
            <TableCell>Paid to</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Sent</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Next</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {refunds.map((refund) => {
            const { id, accountId, accountNumber, memberId, nomineeId, status } = refund;
            const member = nameOf(members, memberId);
            const paidTo =
              nomineeId === null
                ? member
                : (nominees.get(nomineeId) ?? `Nominee ${shortId(nomineeId)}`);
            const amount = formatMoney(refund.amount, refund.currencyCode);
            const act = acts(refund);
            return (
              <TableRow key={id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={accountPath(family, accountId)}
                    variant="body2"
                    sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                  >
                    {accountNumber}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>
                  {paidTo}
                  {nomineeId !== null && (
                    <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
                      Nominee of {member}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={NUMERIC}>{amount}</TableCell>
                <TableCell>{formatInstant(refund.createdAt, timeZone).date}</TableCell>
                <TableCell>
                  <StatusChip
                    value={status}
                    label={REFUND_LABELS[status]}
                    tone={REFUND_TONES[status]}
                  />
                </TableCell>
                <TableCell>
                  {act === 'now' ? (
                    <PayAgainButton
                      family={family}
                      refundId={id}
                      accountNumber={accountNumber}
                      paidTo={paidTo}
                      amount={amount}
                      contextOrganisationId={contextOrganisationId}
                    />
                  ) : act === 'other-branch' ? (
                    `Select ${branchName(refund.branchId)} to pay it again`
                  ) : status === 'SENT' && opensPayouts ? (
                    <Link component={NextLink} href={memberPayoutsPath(memberId)} variant="body2">
                      See their payouts
                      <LinkPendingIndicator />
                    </Link>
                  ) : (
                    '—'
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

/** One page of the loans to be paid from deposits, the latest first. Server Component. */
export function OffsetTable({
  family,
  members,
  timeZone,
  offsets,
  loans,
}: TableProps & {
  offsets: readonly DepositOffset[];
  /** The loans by id, of those the reader can open. */
  loans: ReadonlyMap<string, Loan>;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Loan offsets table">
      <Table aria-label="Loan offsets" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Asked</TableCell>
            <TableCell>Member</TableCell>
            <TableCell>Account</TableCell>
            <TableCell>Loan</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {offsets.map((offset) => {
            const { date, time } = formatInstant(offset.askedAt, timeZone);
            return (
              <TableRow key={offset.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={offsetPath(family, offset.id)}
                    variant="body2"
                    sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                  >
                    {`${date} · ${time}`}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>{nameOf(members, offset.memberId)}</TableCell>
                <TableCell>{offset.accountNumber}</TableCell>
                <TableCell sx={{ overflowWrap: 'anywhere' }}>
                  {offsetLoanText(offset.loan, loans.get(offset.loan))}
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {formatMoney(offset.amount, offset.currencyCode)}
                </TableCell>
                <TableCell>
                  <StatusChip value={offset.status} label={OFFSET_LABELS[offset.status]} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
