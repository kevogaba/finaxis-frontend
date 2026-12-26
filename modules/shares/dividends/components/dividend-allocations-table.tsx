import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { shortId } from '@/lib/format';
import NextLink from '@/components/navigation/next-link';
import { shareAccountPath } from '../../accounts/share-account-rules';
import { formatShareAmount } from '../../products/share-product-rules';
import type { DividendAllocation } from '../dividend-contract';
import { paidAs } from '../dividend-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface DividendAllocationsTableProps {
  rows: readonly DividendAllocation[];
  /** Whether the tax and what each member gets are settled, which posting does. */
  posted: boolean;
  members: ReadonlyMap<string, { displayName: string }>;
  /** Whether the reader may open the share accounts. */
  linked: boolean;
}

/** One page of what each share account earns. Server Component. */
export function DividendAllocationsTable({
  rows,
  posted,
  members,
  linked,
}: DividendAllocationsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Dividend by account table">
      <Table aria-label="Dividend by account" sx={{ minWidth: posted ? 980 : 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Account</TableCell>
            <TableCell sx={NUMERIC}>Worked out on</TableCell>
            <TableCell sx={NUMERIC}>Dividend</TableCell>
            {posted && (
              <>
                <TableCell sx={NUMERIC}>Tax</TableCell>
                <TableCell sx={NUMERIC}>To unpaid shares</TableCell>
                <TableCell sx={NUMERIC}>Member gets</TableCell>
                <TableCell>Paid as</TableCell>
              </>
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => {
            const money = (amount: string | null) =>
              amount === null ? '—' : formatShareAmount(amount, row.currencyCode);
            return (
              <TableRow key={row.id}>
                <TableCell component="th" scope="row">
                  {members.get(row.memberId)?.displayName ?? `Member ${shortId(row.memberId)}`}
                </TableCell>
                <TableCell>
                  {linked ? (
                    <Link component={NextLink} href={shareAccountPath(row.accountId)}>
                      {row.accountNumber}
                    </Link>
                  ) : (
                    row.accountNumber
                  )}
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {row.productCode}
                  </Typography>
                </TableCell>
                <TableCell sx={NUMERIC}>{money(row.basisAmount)}</TableCell>
                <TableCell sx={NUMERIC}>{money(row.gross)}</TableCell>
                {posted && (
                  <>
                    <TableCell sx={NUMERIC}>{money(row.tax)}</TableCell>
                    <TableCell sx={NUMERIC}>{money(row.arrearsToShares)}</TableCell>
                    <TableCell sx={NUMERIC}>{money(row.net)}</TableCell>
                    <TableCell>{paidAs(row)}</TableCell>
                  </>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
