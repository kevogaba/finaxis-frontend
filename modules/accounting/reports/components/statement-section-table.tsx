import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableFooter from '@mui/material/TableFooter';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatAmount, formatDecimal } from '@/lib/accounting/money';
import { CAPTION_SR_ONLY } from './caption-sr-only';
import { ScrollRegion } from './scroll-region';

export interface StatementSectionLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  /** The presented amount, as the statement shows it (its sign kept). */
  amount: string;
  /** The account's own-currency amount, when the account is in a foreign currency. */
  ownCurrency?: { code: string; amount: string; comparative?: string };
  /** The amount a year earlier, when the table compares. */
  comparativeAmount?: string;
}

export interface StatementExtraRow {
  label: string;
  amount: string;
  comparativeAmount?: string;
}

/** The second amount column: both columns' headings and the section's total a year earlier. */
export interface StatementComparison {
  amountLabel: string;
  comparativeLabel: string;
  total: string;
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
  /** Set when the statement is shown beside the one a year earlier. */
  comparison?: StatementComparison;
  ledgerHref: (accountId: string) => string;
}

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
/** The dates wrap on a narrow screen; the fixed width lines the columns up from section to section. */
const HEADING = { textAlign: 'right', whiteSpace: 'normal', width: { md: '28%' } };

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
 * row, any extra rows, and the section total in `tfoot`. `comparison` adds the amounts a year earlier
 * in a second column. A Server Component throughout.
 */
export function StatementSectionTable({
  caption,
  lines,
  total,
  totalLabel,
  emptyText,
  currency,
  extraRows = [],
  comparison,
  ledgerHref,
}: StatementSectionTableProps) {
  return (
    <ScrollRegion label={`${caption} table`}>
      <Table size="small" sx={{ minWidth: 360 }}>
        <Box component="caption" sx={CAPTION_SR_ONLY}>
          {caption}
        </Box>
        <TableHead>
          <TableRow>
            <TableCell component="th" scope="col">
              Account
            </TableCell>
            <TableCell component="th" scope="col" sx={HEADING}>
              {comparison?.amountLabel ?? 'Amount'}
            </TableCell>
            {comparison !== undefined && (
              <TableCell component="th" scope="col" sx={HEADING}>
                {comparison.comparativeLabel}
              </TableCell>
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.length === 0 && (
            <TableRow>
              <TableCell colSpan={comparison === undefined ? 2 : 3}>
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
                  sx={{ fontWeight: 700, mr: 1, whiteSpace: 'nowrap' }}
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
                    {line.ownCurrency.comparative !== undefined &&
                      `, a year earlier ${ownCurrencyAmount(line.ownCurrency.comparative, line.ownCurrency.code)}`}
                  </Typography>
                )}
              </TableCell>
              <TableCell sx={NUMERIC}>{functionalAmount(line.amount, currency)}</TableCell>
              {comparison !== undefined && (
                <TableCell sx={NUMERIC}>
                  {functionalAmount(line.comparativeAmount ?? '0', currency)}
                </TableCell>
              )}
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
              {comparison !== undefined && (
                <TableCell sx={NUMERIC}>
                  {functionalAmount(row.comparativeAmount ?? '0', currency)}
                </TableCell>
              )}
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
            {comparison !== undefined && (
              <TableCell sx={{ ...NUMERIC, fontWeight: 700 }}>
                {functionalAmount(comparison.total, currency)}
              </TableCell>
            )}
          </TableRow>
        </TableFooter>
      </Table>
    </ScrollRegion>
  );
}
