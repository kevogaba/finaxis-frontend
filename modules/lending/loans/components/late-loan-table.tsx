import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { Loan } from '../loan-contract';
import { daysLateText, loanPath, overdueOf, roundedMoney } from '../loan-rules';
import { NUMERIC, Under } from './loan-table';

interface LateLoanTableProps {
  loans: readonly Loan[];
  /** By member id; one the reader can't open shows a short id. */
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
}

/** One page of loans that are late. Server Component. */
export function LateLoanTable({ loans, members }: LateLoanTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Late loans table">
      <Table aria-label="Late loans" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Loan</TableCell>
            <TableCell>Member</TableCell>
            <TableCell sx={NUMERIC}>Overdue</TableCell>
            <TableCell>Late since</TableCell>
            <TableCell sx={NUMERIC}>Still owed</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {loans.map((loan) => {
            const member = members.get(loan.memberId);
            return (
              <TableRow key={loan.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={loanPath(loan.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {loan.loanNumber}
                    <LinkPendingIndicator />
                  </Link>
                  <Under>{loan.productName}</Under>
                </TableCell>
                <TableCell>
                  {member?.displayName ?? `Member ${shortId(loan.memberId)}`}
                  {member?.memberNumber && <Under>{member.memberNumber}</Under>}
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {roundedMoney(overdueOf(loan), loan.currencyCode)}
                </TableCell>
                <TableCell>
                  {loan.lateSince === null ? '—' : formatBusinessDate(loan.lateSince, 'short')}
                  <Under>{daysLateText(loan)}</Under>
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {roundedMoney(loan.owed.total, loan.currencyCode)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
