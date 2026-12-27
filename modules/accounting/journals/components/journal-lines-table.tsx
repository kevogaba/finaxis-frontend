import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableFooter from '@mui/material/TableFooter';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatAmount } from '@/lib/accounting/money';
import { journalTotals, lineFunctionalAmount } from '../journal-balance';
import type { ManualJournalLine } from '../journal-contract';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/**
 * The line fields the table reads: a manual journal's line, or a posted line (R16), which also
 * carries its sub-ledger reference.
 */
export type JournalTableLine = Pick<
  ManualJournalLine,
  | 'lineNumber'
  | 'accountCode'
  | 'accountName'
  | 'side'
  | 'amount'
  | 'currencyCode'
  | 'narrative'
  | 'functionalPerUnitRate'
> & {
  functionalAmount?: string | null;
  subledgerReference?: string | null;
  /** A manual line's flag; a posted line has none. */
  settlesAtCarrying?: boolean;
  /** Two of a preview's facts: what the line is worth at its rate, and that posting adds it. */
  marketFunctionalAmount?: string | null;
  addedOnPosting?: boolean;
};

/** A plain decimal (no grouping) when the currency is unknown: the amount is shown as stored. */
function money(value: string, currencyCode: string | null): string {
  return currencyCode === null ? value : formatAmount(value, currencyCode);
}

interface JournalLinesTableProps {
  lines: readonly JournalTableLine[];
  /** The organisation's functional currency, or `null` when it could not be read. */
  functionalCurrency: string | null;
  label?: string;
}

/**
 * A journal's lines with exact totals. Server Component. Each amount sits in its side's column in
 * the line's own currency; the totals row and the balance line are in the functional currency.
 */
export function JournalLinesTable({
  lines,
  functionalCurrency,
  label = 'Journal lines',
}: JournalLinesTableProps) {
  const totals = journalTotals(lines, functionalCurrency);
  const difference = totals.difference;
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
        <Table aria-label={label} sx={{ minWidth: 880 }}>
          <TableHead>
            <TableRow>
              <TableCell>No.</TableCell>
              <TableCell>Account</TableCell>
              <TableCell>Narrative</TableCell>
              <TableCell sx={NUMERIC}>Debit</TableCell>
              <TableCell sx={NUMERIC}>Credit</TableCell>
              <TableCell sx={NUMERIC}>Rate</TableCell>
              <TableCell sx={NUMERIC}>Functional amount</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {lines.map((line) => {
              const functional = lineFunctionalAmount(line, functionalCurrency);
              const isDebit = line.side === 'DEBIT';
              const amount = money(line.amount, line.currencyCode);
              return (
                <TableRow key={line.lineNumber}>
                  <TableCell>{line.lineNumber}</TableCell>
                  <TableCell>
                    {line.accountCode} · {line.accountName}
                  </TableCell>
                  <TableCell>
                    {line.narrative ?? '—'}
                    {line.subledgerReference && (
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        Sub-ledger reference: {line.subledgerReference}
                      </Typography>
                    )}
                    {line.settlesAtCarrying && (
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        Settles at the carrying value
                      </Typography>
                    )}
                    {line.marketFunctionalAmount && (
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        Worth {money(line.marketFunctionalAmount, functionalCurrency)} at the rate
                        given
                      </Typography>
                    )}
                    {line.addedOnPosting && (
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        Added on posting: the realised {isDebit ? 'loss' : 'gain'}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell sx={NUMERIC}>{isDebit ? amount : ''}</TableCell>
                  <TableCell sx={NUMERIC}>{isDebit ? '' : amount}</TableCell>
                  <TableCell sx={NUMERIC}>{line.functionalPerUnitRate ?? '—'}</TableCell>
                  <TableCell sx={NUMERIC}>
                    {functional === null ? 'Not converted' : money(functional, functionalCurrency)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={3} sx={{ fontWeight: 700 }}>
                Total
              </TableCell>
              <TableCell sx={{ ...NUMERIC, fontWeight: 700 }}>
                {totals.debit === null ? '' : money(totals.debit, functionalCurrency)}
              </TableCell>
              <TableCell sx={{ ...NUMERIC, fontWeight: 700 }}>
                {totals.credit === null ? '' : money(totals.credit, functionalCurrency)}
              </TableCell>
              <TableCell />
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      </TableContainer>
      <Box role="status" aria-live="polite" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        {totals.balanced === true && <Chip size="small" color="success" label="Balanced" />}
        {totals.balanced === false && difference !== null && (
          <Chip
            size="small"
            color="error"
            label={`Out of balance by ${money(difference.replace(/^-/, ''), functionalCurrency)}`}
          />
        )}
        {totals.balanced === null && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Totals appear when every foreign-currency line has its rate.
          </Typography>
        )}
      </Box>
    </Box>
  );
}
