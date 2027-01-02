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
import { shortId } from '@/lib/format';
import type { Loan } from '../loan-contract';
import { formatMoney } from '../../products/loan-product-rules';
import { loanChip, loanPath, nextPayment, roundedMoney } from '../loan-rules';

export const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

export function Under({ children }: { children: string }) {
  return (
    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
      {children}
    </Typography>
  );
}

export function LoanChip({ loan }: { loan: Loan }) {
  return <StatusChip value={loan.status} {...loanChip(loan)} />;
}

interface LoanTableProps {
  loans: readonly Loan[];
  /** Names by member id; one the reader can't open shows a short id. Left out among one member's own
   * loans, which show what was lent instead. */
  members?: ReadonlyMap<string, { displayName: string }>;
}

/** One page of loans. Server Component. */
export function LoanTable({ loans, members }: LoanTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Loans table">
      <Table aria-label="Loans" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Loan</TableCell>
            {members ? <TableCell>Member</TableCell> : <TableCell sx={NUMERIC}>Lent</TableCell>}
            <TableCell sx={NUMERIC}>Still owed</TableCell>
            <TableCell sx={NUMERIC}>Next payment</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {loans.map((loan) => {
            const next = nextPayment(loan);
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
                {members ? (
                  <TableCell>
                    {members.get(loan.memberId)?.displayName ?? `Member ${shortId(loan.memberId)}`}
                  </TableCell>
                ) : (
                  <TableCell sx={NUMERIC}>{formatMoney(loan.lent, loan.currencyCode)}</TableCell>
                )}
                <TableCell sx={NUMERIC}>
                  {roundedMoney(loan.owed.total, loan.currencyCode)}
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {next === null ? (
                    '—'
                  ) : (
                    <>
                      {next.amount}
                      <Under>{next.when}</Under>
                    </>
                  )}
                </TableCell>
                <TableCell>
                  <LoanChip loan={loan} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
