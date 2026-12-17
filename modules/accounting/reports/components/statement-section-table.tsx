import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableFooter from '@mui/material/TableFooter';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatAmount, formatDecimal } from '@/lib/accounting/money';
import { CAPTION_SR_ONLY } from './caption-sr-only';

export interface StatementSectionLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  /** The presented amount, as the statement shows it (its sign kept). */
  amount: string;
  /** The account's own-currency amount, when the account is in a foreign currency. */
  ownCurrency?: { code: string; amount: string };
}

export interface StatementExtraRow {
  label: string;
  amount: string;
}

interface StatementSectionTableProps {
  caption: string;
  lines: readonly StatementSectionLine[];
  total: string;
  totalLabel: string;
  emptyText: string;
  /** The functional currency, or `null` when it is unknown (the statement carries none). */
  currency: string | null;
  /** Rows after the lines and before the total (current earnings on the balance sheet). */
  extraRows?: readonly StatementExtraRow[];
  ledgerHref: (accountId: string) => string;
}

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

/** A functional figure in the report currency (R9), or a plain decimal when the currency is unknown. */
function functionalAmount(value: string, currency: string | null): string {
  return currency === null ? formatDecimal(value) : formatAmount(value, currency);
}

/**
 * An own-currency figure, shown with its ISO code (`USD 1,000.00`): a locale's currency symbol
 * would read as `$` or `US$`, which names no code.
 */
function ownCurrencyAmount(value: string, code: string): string {
  return `${code} ${formatDecimal(value)}`;
}

/**
 * One section of a statement (R13, R14): a line per account in the order given, an empty-section
 * row, any extra rows, and the section total in `tfoot`. A Server Component throughout.
 */
export function StatementSectionTable({
  caption,
  lines,
  total,
  totalLabel,
  emptyText,
  currency,
  extraRows = [],
  ledgerHref,
}: StatementSectionTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${caption} table`}>
      <Table size="small" sx={{ minWidth: 360 }}>
        <Box component="caption" sx={CAPTION_SR_ONLY}>
          {caption}
        </Box>
        <TableHead>
          <TableRow>
            <TableCell component="th" scope="col">
              Account
            </TableCell>
            <TableCell component="th" scope="col" sx={NUMERIC}>
              Amount
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.length === 0 && (
            <TableRow>
              <TableCell colSpan={2}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {emptyText}
                </Typography>
              </TableCell>
            </TableRow>
          )}
          {lines.map((line) => (
            <TableRow key={line.accountId}>
              <TableCell component="th" scope="row">
                <Link
                  component={NextLink}
                  href={ledgerHref(line.accountId)}
                  underline="hover"
                  sx={{ fontWeight: 700, mr: 1 }}
                >
                  {line.accountCode}
                  <LinkPendingIndicator />
                </Link>
                <Typography component="span" variant="body2">
                  {line.accountName}
                </Typography>
                {line.ownCurrency !== undefined && (
                  <Typography
                    component="span"
                    variant="caption"
                    sx={{ display: 'block', color: 'text.secondary' }}
                  >
                    In {line.ownCurrency.code}:{' '}
                    {ownCurrencyAmount(line.ownCurrency.amount, line.ownCurrency.code)}
                  </Typography>
                )}
              </TableCell>
              <TableCell sx={NUMERIC}>{functionalAmount(line.amount, currency)}</TableCell>
            </TableRow>
          ))}
          {extraRows.map((row) => (
            <TableRow key={row.label}>
              <TableCell component="th" scope="row">
                <Typography component="span" variant="body2">
                  {row.label}
                </Typography>
              </TableCell>
              <TableCell sx={NUMERIC}>{functionalAmount(row.amount, currency)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell component="th" scope="row" sx={{ fontWeight: 700 }}>
              {totalLabel}
            </TableCell>
            <TableCell sx={{ ...NUMERIC, fontWeight: 700 }}>
              {functionalAmount(total, currency)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </TableContainer>
  );
}
