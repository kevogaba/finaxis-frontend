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

/** What each branch holds for a member. An address is `null` where the reader can't go there. */
export function HeldMoneyTable({
  held: { branches, currencyCode },
  branchLabel,
  hrefFor,
  payBackHref,
}: {
  held: HeldMoney;
  branchLabel: (id: string) => string;
  hrefFor: (branchId: string) => string | null;
  payBackHref: (branchId: string) => string | null;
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
            const acts = [
              { label: 'Pay what is owed', href: hrefFor(branchId) },
              { label: 'Pay it back', href: payBackHref(branchId) },
            ].filter((act): act is { label: string; href: string } => act.href !== null);
            return (
              <TableRow key={branchId}>
                <TableCell component="th" scope="row">
                  {branchLabel(branchId)}
                </TableCell>
                <TableCell sx={NUMERIC}>{formatCash(amount, currencyCode)}</TableCell>
                <TableCell sx={{ textAlign: 'right' }}>
                  {acts.length === 0
                    ? '—'
                    : acts.map(({ label, href }) => (
                        <Button
                          key={label}
                          component={NextLink}
                          href={href}
                          size="small"
                          aria-label={`${label} from ${branchLabel(branchId)}`}
                        >
                          {label}
                        </Button>
                      ))}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
