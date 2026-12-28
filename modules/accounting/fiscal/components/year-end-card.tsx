import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import {
  absoluteAmount,
  compareAmounts,
  formatAmount,
  trimToMinorUnit,
} from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate, shortId } from '@/lib/format';
import { ScrollRegion } from '../../reports/components/scroll-region';
import { labelFor, POSTING_SIDES } from '../../reference-data';
import type { ClosePreview } from '../fiscal-contract';

const TITLE = 'Year-end close';

/** The most accounts one scope's closing journal may clear; the close refuses more. */
const MAX_ACCOUNTS_CLEARED = 2000;

type PreviewScope = ClosePreview['scopes'][number];

/** `Profit KES 1,200.00`, `Loss KES 1,200.00` or `KES 0.00`: the sign is always in words. */
function resultText(scope: PreviewScope, currency: string): string {
  const amount = formatAmount(
    trimToMinorUnit(absoluteAmount(scope.netEarnings), currency),
    currency,
  );
  const sign = compareAmounts(scope.netEarnings, '0');
  if (sign === 0) return amount;
  return `${sign === 1 ? 'Profit' : 'Loss'} ${amount}`;
}

interface YearEndPreviewProps {
  preview: ClosePreview;
  branchNames: ReadonlyMap<string, string>;
  canViewChart: boolean;
}

/**
 * What closing the year's last period would post now: for each branch, the income and expense
 * accounts it clears and the profit or loss it moves. An estimate, not a check that a close would
 * pass, except for the one thing it can tell: a missing retained-earnings account.
 */
export function YearEndPreview({ preview, branchNames, canViewChart }: YearEndPreviewProps) {
  const { scopes, functionalCurrencyCode: currency } = preview;
  const tooLarge = scopes.some((scope) => scope.accountsCleared > MAX_ACCOUNTS_CLEARED);
  return (
    <SectionCard title={TITLE}>
      <Box sx={{ display: 'grid', gap: 3, p: 4.5 }}>
        <Typography sx={{ color: 'text.secondary' }}>
          {`Closing the last period closes the year: income and expense balances move to retained earnings, dated ${formatBusinessDate(preview.asOf, 'short')}. These figures come from what is posted now and change until the close.`}
        </Typography>
        {!preview.retainedEarningsDesignated && (
          <Alert severity="warning">
            {
              "The year can't be closed yet: no active account has the Retained earnings designation. "
            }
            {canViewChart && (
              <Link component={NextLink} href="/accounting/accounts" underline="always">
                Open the chart of accounts
              </Link>
            )}
          </Alert>
        )}
        {tooLarge && (
          <Alert severity="warning">
            {
              "The platform closes at most 2,000 accounts for each branch, so this year can't be closed as it stands. Contact support."
            }
          </Alert>
        )}
        {scopes.length === 0 ? (
          <Typography>There are no income or expense balances to close.</Typography>
        ) : (
          <ScrollRegion label={`${TITLE} table`}>
            <Table aria-label={TITLE} sx={{ minWidth: 640 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Branch</TableCell>
                  <TableCell align="right">Accounts to clear</TableCell>
                  <TableCell align="right">Profit or loss</TableCell>
                  <TableCell>Retained earnings</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {scopes.map((scope) => (
                  <TableRow key={scope.branchId ?? 'none'}>
                    <TableCell component="th" scope="row">
                      {scope.branchId === null
                        ? 'No branch (institution level)'
                        : (branchNames.get(scope.branchId) ?? `Branch ${shortId(scope.branchId)}`)}
                    </TableCell>
                    <TableCell align="right">{scope.accountsCleared}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {resultText(scope, currency)}
                    </TableCell>
                    <TableCell>
                      {scope.retainedEarningsSide === null
                        ? 'No entry'
                        : labelFor(POSTING_SIDES, scope.retainedEarningsSide)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollRegion>
        )}
      </Box>
    </SectionCard>
  );
}

interface YearEndClosedProps {
  /** The year's last day (wire date): the closing journals carry it. */
  endDate: string;
  canReadJournals: boolean;
  canReadReports: boolean;
}

/** A closed year: where its closing journals are, and its trial balance before them. */
export function YearEndClosed({ endDate, canReadJournals, canReadReports }: YearEndClosedProps) {
  const iso = fromWireDate(endDate);
  const window = `from=${iso}&to=${iso}`;
  return (
    <SectionCard title={TITLE}>
      <Box sx={{ display: 'grid', justifyItems: 'start', gap: 2, p: 4.5 }}>
        <Typography sx={{ color: 'text.secondary' }}>
          {`This year is closed. Any closing journals are dated ${formatBusinessDate(endDate, 'short')}. To correct the year, reopen its last period first.`}
        </Typography>
        {canReadJournals && (
          <Link component={NextLink} href={`/accounting/journals?${window}&entry_type=CLOSING`}>
            Closing journals
          </Link>
        )}
        {canReadReports && (
          <Link
            component={NextLink}
            href={`/accounting/reports/trial-balance?${window}&exclude_closing_journals=true`}
          >
            Trial balance before closing
          </Link>
        )}
      </Box>
    </SectionCard>
  );
}
