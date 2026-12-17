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
import { TruncatedText } from '@/components/data-display/truncated-text';
import { formatBusinessDate } from '@/lib/format';
import type { FiscalYear } from '../fiscal-contract';
import { FiscalYearStatusChip } from './fiscal-year-status-chip';

const NAME_MAX_WIDTH = 280;

interface FiscalYearsTableProps {
  years: readonly FiscalYear[];
}

/**
 * The fiscal years of one page, newest first. Server Component: the code links to the year record.
 * The region scrolls sideways at 375 px, so a long name never widens the page.
 */
export function FiscalYearsTable({ years }: FiscalYearsTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Fiscal years table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Fiscal years" sx={{ minWidth: 880 }}>
        <TableHead>
          <TableRow>
            <TableCell>Code</TableCell>
            <TableCell>Name</TableCell>
            <TableCell>Starts</TableCell>
            <TableCell>Ends</TableCell>
            <TableCell>Periods</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {years.map((year) => (
            <TableRow key={year.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/accounting/fiscal/${year.id}`}
                  variant="body2"
                  noWrap
                  title={year.code}
                  sx={{ display: 'block', maxWidth: 160, fontFamily: 'monospace', fontWeight: 700 }}
                >
                  {year.code}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <TruncatedText value={year.name} maxWidth={NAME_MAX_WIDTH} />
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span">
                  {formatBusinessDate(year.startDate, 'short')}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span">
                  {formatBusinessDate(year.endDate, 'short')}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span">
                  {year.status.periodCount}
                </Typography>
              </TableCell>
              <TableCell>
                <FiscalYearStatusChip status={year.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
