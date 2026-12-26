import Alert from '@mui/material/Alert';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { formatAmount } from '@/lib/accounting/money';
import type { BranchShares } from '../opening-shares-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface ShareComparisonProps {
  rows: readonly BranchShares[];
  branchLabel: (branchId: string | null) => string;
  currencyCode: string;
  /** Only `false` when the batch's own lines couldn't be read: the members' totals stand alone. */
  compared: boolean;
}

/** The sentence over the table: whether the batch can be submitted as far as shares go. */
function agreement(rows: readonly BranchShares[]): string | null {
  const apart = rows.filter((row) => row.difference !== null).length;
  if (apart === 0) return null;
  return apart === 1
    ? "One branch doesn't agree yet. The batch can be submitted once its share capital line and its members' shares are the same amount."
    : `${String(apart)} branches don't agree yet. The batch can be submitted once each branch's share capital line and its members' shares are the same amount.`;
}

/** The share capital line of each branch beside what its members open with. Server Component. */
export function ShareComparison({
  rows,
  branchLabel,
  currencyCode,
  compared,
}: ShareComparisonProps) {
  const message = compared ? agreement(rows) : null;
  return (
    <>
      {compared && rows.length > 0 && (
        <Alert severity={message === null ? 'success' : 'warning'} role="note" sx={{ m: 4 }}>
          {message ?? "Every branch agrees with its members' shares."}
        </Alert>
      )}
      <TableContainer tabIndex={0} role="region" aria-label="Share capital by branch table">
        <Table aria-label="Share capital by branch" sx={{ minWidth: 640 }}>
          <TableHead>
            <TableRow>
              <TableCell>Branch</TableCell>
              <TableCell sx={NUMERIC}>Share accounts</TableCell>
              <TableCell sx={NUMERIC}>Members&apos; shares</TableCell>
              {compared && (
                <>
                  <TableCell sx={NUMERIC}>Share capital line</TableCell>
                  <TableCell sx={NUMERIC}>Difference</TableCell>
                </>
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.branchId ?? 'head-office'}>
                <TableCell>{branchLabel(row.branchId)}</TableCell>
                <TableCell sx={NUMERIC}>{row.accounts}</TableCell>
                <TableCell sx={NUMERIC}>{formatAmount(row.members, currencyCode)}</TableCell>
                {compared && (
                  <>
                    <TableCell sx={NUMERIC}>{formatAmount(row.ledger, currencyCode)}</TableCell>
                    <TableCell sx={NUMERIC}>
                      {row.difference === null
                        ? 'None'
                        : `${formatAmount(row.difference, currencyCode)} ${
                            row.membersHigher ? 'too much' : 'missing'
                          }`}
                    </TableCell>
                  </>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  );
}
