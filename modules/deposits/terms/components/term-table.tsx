import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { isPositiveAmount } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import { formatMoney } from '../../products/deposit-product-rules';
import type { DepositTerm } from '../term-contract';
import { monthsText, rateText, TERM_STATUS } from '../term-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;
const DAY = { whiteSpace: 'nowrap' } as const;

/** Every time the account's money was placed, and how it ended. */
export function TermTable({ terms }: { terms: readonly DepositTerm[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Terms table">
      <Table aria-label="Terms" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Placed on</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>For</TableCell>
            <TableCell>Rate</TableCell>
            <TableCell>Ended on</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {terms.map((term) => {
            const { label, tone } = TERM_STATUS[term.status];
            return (
              <TableRow key={term.id}>
                <TableCell component="th" scope="row" sx={DAY}>
                  {formatBusinessDate(term.placedOn, 'short')}
                </TableCell>
                <TableCell sx={NUMERIC}>{formatMoney(term.principal, term.currencyCode)}</TableCell>
                <TableCell>
                  {term.months === null ? 'Until asked back' : monthsText(term.months)}
                </TableCell>
                <TableCell>{rateText(term.ratePercent)}</TableCell>
                <TableCell sx={DAY}>
                  {term.endedOn === null ? '—' : formatBusinessDate(term.endedOn, 'short')}
                </TableCell>
                <TableCell>
                  <StatusChip value={term.status} label={label} tone={tone} />
                  {term.lostInterest !== null && isPositiveAmount(term.lostInterest) && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {formatMoney(term.lostInterest, term.currencyCode)} of interest lost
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
