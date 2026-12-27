import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import NextLink from '@/components/navigation/next-link';
import { formatCash } from '../../tills/till-rules';
import type { HeldMoney } from '../held-contract';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What each branch holds for a member. `hrefFor` is `null` where the reader can't use it. */
export function HeldMoneyTable({
  held: { branches, currencyCode },
  branchLabel,
  hrefFor,
}: {
  held: HeldMoney;
  branchLabel: (id: string) => string;
  hrefFor: (branchId: string) => string | null;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Money held table">
      <Table aria-label="Money held">
        <TableHead>
          <TableRow>
            <TableCell>Branch</TableCell>
            <TableCell sx={NUMERIC}>Held</TableCell>
            <TableCell sx={{ textAlign: 'right' }}>Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {branches.map(({ branchId, amount }) => {
            const href = hrefFor(branchId);
            return (
              <TableRow key={branchId}>
                <TableCell component="th" scope="row">
                  {branchLabel(branchId)}
                </TableCell>
                <TableCell sx={NUMERIC}>{formatCash(amount, currencyCode)}</TableCell>
                <TableCell sx={{ textAlign: 'right' }}>
                  {href === null ? (
                    '—'
                  ) : (
                    <Button
                      component={NextLink}
                      href={href}
                      size="small"
                      aria-label={`Pay what is owed from ${branchLabel(branchId)}`}
                    >
                      Pay what is owed
                    </Button>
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
