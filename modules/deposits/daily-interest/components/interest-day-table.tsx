import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { compareAmounts } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import { formatMoney } from '../../products/deposit-product-rules';
import type { InterestDay } from '../daily-interest-contract';
import { DAY_STATUS } from '../daily-interest-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** The days a product's interest was worked out for. Server Component. */
export function InterestDayTable({
  days,
  branchLabel,
  opensJournalsAt,
}: {
  days: readonly InterestDay[];
  branchLabel: (branchId: string) => string;
  /** Whether the reader may open the posted journals of a branch. */
  opensJournalsAt: (branchId: string) => boolean;
}) {
  const showJournals = days.some(({ branchId }) => opensJournalsAt(branchId));
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Daily interest table">
      <Table aria-label="Daily interest" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Day</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell sx={NUMERIC}>Accounts</TableCell>
            <TableCell sx={NUMERIC}>Earned</TableCell>
            <TableCell>Status</TableCell>
            {showJournals && <TableCell>In the books</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {days.map((day) => {
            const { label, tone } = DAY_STATUS[day.status];
            const branch = branchLabel(day.branchId);
            const on = formatBusinessDate(day.on, 'short');
            return (
              <TableRow key={day.id}>
                <TableCell component="th" scope="row" sx={{ whiteSpace: 'nowrap' }}>
                  {on}
                </TableCell>
                <TableCell>{branch}</TableCell>
                <TableCell sx={NUMERIC}>{day.accounts.toLocaleString('en-GB')}</TableCell>
                <TableCell sx={NUMERIC}>
                  {formatMoney(day.posted, day.currencyCode)}
                  {compareAmounts(day.notTakenBack, '0') > 0 && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {formatMoney(day.notTakenBack, day.currencyCode)} paid on deposits undone
                      later
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <StatusChip value={day.status} label={label} tone={tone} />
                </TableCell>
                {showJournals && (
                  <TableCell>
                    {day.journalId === null ? (
                      'Nothing'
                    ) : !opensJournalsAt(day.branchId) ? (
                      'Posted'
                    ) : (
                      <Link
                        component={NextLink}
                        href={`/accounting/journals/${day.journalId}`}
                        variant="body2"
                        aria-label={`View journal of ${on}, ${branch}`}
                      >
                        View journal
                        <LinkPendingIndicator />
                      </Link>
                    )}
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
