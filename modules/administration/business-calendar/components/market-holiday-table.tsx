import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { formatBusinessDate } from '@/lib/format';
import { TruncatedText } from '@/components/data-display/truncated-text';
import type { MarketHoliday } from '../business-calendar-contract';

/** The market's public holidays by date, read only. The citation is the notice that makes the day one. */
export function MarketHolidayTable({ holidays }: { holidays: readonly MarketHoliday[] }) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Public holidays table"
      sx={{ minHeight: 240 }}
    >
      <Table aria-label="Public holidays" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>Holiday</TableCell>
            <TableCell>Source</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {holidays.map((holiday) => (
            <TableRow key={holiday.id} hover>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(holiday.holidayDate, 'short')}
              </TableCell>
              <TableCell>
                <TruncatedText value={holiday.name} maxWidth={260} />
              </TableCell>
              <TableCell>
                <TruncatedText value={holiday.sourceCitation} maxWidth={320} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
