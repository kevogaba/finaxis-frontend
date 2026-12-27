import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatDecimal, trimToMinorUnit, trimTrailingZeros } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import {
  daysLate,
  differencePath,
  lateness,
  PROBLEM_LABELS,
  RESOLUTION_LABELS,
} from '../difference-rules';
import type { DifferenceRow } from '../difference-service';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;
const SECONDARY = { color: 'text.secondary', overflowWrap: 'anywhere' } as const;

const settleBy = ({ difference }: DifferenceRow) => {
  if (!difference.open) {
    return difference.resolution === null
      ? 'Settled itself'
      : RESOLUTION_LABELS[difference.resolution];
  }
  return difference.settleBy === null
    ? 'No last day'
    : formatBusinessDate(difference.settleBy, 'short');
};

/** What a statement and the books don't agree on, the oldest first. */
export function DifferenceTable({
  rows,
  account,
  today,
  settled,
}: {
  rows: readonly DifferenceRow[];
  /** Its name, and its currency when it can be read. */
  account: (accountId: string) => { name: string; currencyCode: string | null };
  /** Today's business date, `yyyy-mm-dd`. */
  today: string;
  /** Whether these were settled, rather than wait. */
  settled: boolean;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Differences table">
      <Table aria-label="Differences" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Problem</TableCell>
            <TableCell>Account</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Found</TableCell>
            <TableCell>{settled ? 'How it was settled' : 'Settle by'}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => {
            const { difference, line, record } = row;
            const { name, currencyCode } = account(difference.accountId);
            const amount = line?.amount ?? record?.amount;
            const late = daysLate(difference, today);
            const about = [line?.details, line?.reference, record?.name].filter(Boolean);
            return (
              <TableRow key={difference.id}>
                <TableCell component="th" scope="row" sx={{ maxWidth: 360 }}>
                  <Link
                    component={NextLink}
                    href={differencePath(difference.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {PROBLEM_LABELS[difference.problem]}
                    <LinkPendingIndicator />
                  </Link>
                  {about.length > 0 && (
                    <Typography variant="body2" sx={SECONDARY}>
                      {about.join(' · ')}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{name}</TableCell>
                <TableCell sx={NUMERIC}>
                  {amount === undefined
                    ? '—'
                    : currencyCode === null
                      ? formatDecimal(trimTrailingZeros(amount))
                      : `${currencyCode} ${formatDecimal(trimToMinorUnit(amount, currencyCode))}`}
                </TableCell>
                <TableCell>{formatBusinessDate(difference.foundOn, 'short')}</TableCell>
                <TableCell>
                  {settleBy(row)}
                  {late > 0 && (
                    <Typography variant="body2" sx={{ color: 'error.main', fontWeight: 600 }}>
                      {lateness(late)}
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
