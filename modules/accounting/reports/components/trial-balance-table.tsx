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
import { EmptyState } from '@/components/data-display/empty-state';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatAmount, formatSignedAmount, signedSide } from '@/lib/accounting/money';
import { ACCOUNT_CLASSES, labelFor } from '@/modules/accounting/reference-data';
import type { TrialBalance, TrialBalanceLine } from '../report-contract';
import { CAPTION_SR_ONLY } from './caption-sr-only';

/** A movement or closing side: blank when it is zero, so the non-zero side reads alone. */
function sideCell(value: string, currency: string): string {
  return signedSide(value) === null ? '' : formatAmount(value, currency);
}

function LineAccount({
  line,
  href,
  foreign,
}: {
  line: TrialBalanceLine;
  href: string;
  /** The account is held in a currency other than the report's functional currency. */
  foreign: boolean;
}) {
  return (
    <>
      <Link component={NextLink} href={href} variant="body2" sx={{ fontWeight: 700 }}>
        {line.accountCode}
        <LinkPendingIndicator />
      </Link>
      <Typography variant="body2" component="div">
        {line.accountName}
      </Typography>
      {foreign && (
        <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
          {`In ${line.accountCurrencyCode}: opening ${formatSignedAmount(line.accountCurrencyOpeningSigned, line.accountCurrencyCode)}, closing ${formatSignedAmount(line.accountCurrencyClosingSigned, line.accountCurrencyCode)}`}
        </Typography>
      )}
    </>
  );
}

interface TrialBalanceTableProps {
  report: TrialBalance;
  /** The ledger link of an account, built by the page with the report's window and branch. */
  ledgerHref: (accountId: string) => string;
}

/**
 * The trial balance (R10): every account in code order, its opening, movements and closing split
 * into debit and credit, and the totals of the closing columns. Server Component.
 */
export function TrialBalanceTable({ report, ledgerHref }: TrialBalanceTableProps) {
  if (report.lines.length === 0) {
    return (
      <Box sx={{ display: 'grid', justifyItems: 'center' }}>
        <EmptyState title="Nothing was posted or carried in this window." />
      </Box>
    );
  }
  const currency = report.functionalCurrencyCode;
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Trial balance table"
      sx={{ maxHeight: { md: 'calc(100dvh - 340px)' }, minHeight: 240 }}
    >
      <Table stickyHeader sx={{ minWidth: 960 }}>
        <Box component="caption" sx={CAPTION_SR_ONLY}>
          Trial balance
        </Box>
        <TableHead>
          <TableRow>
            <TableCell component="th" scope="col">
              Account
            </TableCell>
            <TableCell component="th" scope="col">
              Class
            </TableCell>
            <TableCell component="th" scope="col" align="right">
              Opening
            </TableCell>
            <TableCell component="th" scope="col" align="right">
              Debit
            </TableCell>
            <TableCell component="th" scope="col" align="right">
              Credit
            </TableCell>
            <TableCell component="th" scope="col" align="right">
              Closing debit
            </TableCell>
            <TableCell component="th" scope="col" align="right">
              Closing credit
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {report.lines.map((line) => (
            <TableRow key={line.accountId}>
              <TableCell component="th" scope="row">
                <LineAccount
                  line={line}
                  href={ledgerHref(line.accountId)}
                  foreign={line.accountCurrencyCode !== currency}
                />
              </TableCell>
              <TableCell>{labelFor(ACCOUNT_CLASSES, line.accountClass)}</TableCell>
              <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatSignedAmount(line.openingSigned, currency)}
              </TableCell>
              <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {sideCell(line.debitMovement, currency)}
              </TableCell>
              <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {sideCell(line.creditMovement, currency)}
              </TableCell>
              <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {sideCell(line.closingDebit, currency)}
              </TableCell>
              <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {sideCell(line.closingCredit, currency)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell component="th" scope="row">
              Totals
            </TableCell>
            <TableCell>
              {report.balanced && <StatusChip value="BALANCED" label="Balanced" tone="success" />}
            </TableCell>
            <TableCell />
            <TableCell />
            <TableCell />
            <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {formatAmount(report.totalDebit, currency)}
            </TableCell>
            <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {formatAmount(report.totalCredit, currency)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </TableContainer>
  );
}
