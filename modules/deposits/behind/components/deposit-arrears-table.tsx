import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { memberDepositsPath, monthText } from '../../accounts/deposit-account-rules';
import { formatMoney } from '../../products/deposit-product-rules';
import type { DepositArrears } from '../behind-contract';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface DepositArrearsTableProps {
  rows: readonly DepositArrears[];
  branchLabel: (branchId: string) => string;
  /** Names by member id; without one the member's number stands alone, and links nowhere. */
  members: ReadonlyMap<string, { displayName: string }>;
}

/** One page of members behind with their monthly deposits. Server Component. */
export function DepositArrearsTable({ rows, branchLabel, members }: DepositArrearsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Members behind on deposits table">
      <Table aria-label="Members behind on deposits" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell>Behind since</TableCell>
            <TableCell sx={NUMERIC}>Earlier months</TableCell>
            <TableCell sx={NUMERIC}>With this month</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => {
            const name = members.get(row.memberId)?.displayName;
            return (
              <TableRow key={row.memberId}>
                <TableCell component="th" scope="row">
                  {name === undefined ? (
                    row.memberNumber
                  ) : (
                    <>
                      <Link
                        component={NextLink}
                        href={memberDepositsPath(row.memberId)}
                        variant="body2"
                        sx={{ fontWeight: 700 }}
                      >
                        {name}
                        <LinkPendingIndicator />
                      </Link>
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        {row.memberNumber}
                      </Typography>
                    </>
                  )}
                </TableCell>
                <TableCell>{branchLabel(row.branchId)}</TableCell>
                <TableCell>{monthText(fromWireDate(row.since))}</TableCell>
                <TableCell sx={NUMERIC}>{formatMoney(row.overdue, row.currencyCode)}</TableCell>
                <TableCell sx={NUMERIC}>
                  {formatMoney(row.withThisMonth, row.currencyCode)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
