import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import { FISCAL_PERIOD_STATUSES, labelFor, periodStatusTone } from '../../reference-data';
import type { FiscalPeriod } from '../fiscal-contract';

const NAME_MAX_WIDTH = 280;

interface FiscalPeriodsTableProps {
  periods: readonly FiscalPeriod[];
}

/**
 * One page of a year's periods, in date order. Server Component: the name links to the period
 * record. The region scrolls sideways at 375 px.
 */
export function FiscalPeriodsTable({ periods }: FiscalPeriodsTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Periods table"
      sx={{ maxHeight: { md: 'calc(100dvh - 360px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Periods" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>No.</TableCell>
            <TableCell>Name</TableCell>
            <TableCell>Starts</TableCell>
            <TableCell>Ends</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {periods.map((period) => (
            <TableRow key={period.id}>
              <TableCell>
                <Typography variant="body2" component="span" sx={{ fontFamily: 'monospace' }}>
                  {period.number}
                </Typography>
              </TableCell>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/accounting/fiscal/periods/${period.id}`}
                  variant="body2"
                  sx={{ display: 'block', maxWidth: NAME_MAX_WIDTH, fontWeight: 700 }}
                >
                  <TruncatedText value={period.name} maxWidth={NAME_MAX_WIDTH} />
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span">
                  {formatBusinessDate(period.startDate, 'short')}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span">
                  {formatBusinessDate(period.endDate, 'short')}
                </Typography>
              </TableCell>
              <TableCell>
                <StatusChip
                  value={period.status}
                  label={labelFor(FISCAL_PERIOD_STATUSES, period.status)}
                  tone={periodStatusTone(period.status)}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
