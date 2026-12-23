import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatBusinessDate } from '@/lib/format';
import { countryLabel } from '@/modules/platform-administration/tenants/tenant-rules';
import type { MarketHoliday } from '../market-holiday-contract';
import { holidayCanChange } from '../market-holiday-rules';
import { MarketHolidayRowActions } from './market-holiday-row-actions';

export interface MarketHolidayTableProps {
  holidays: readonly MarketHoliday[];
  /** Whether the caller may rename and cancel (`market_holiday.manage` with its view). */
  canManage: boolean;
  contextOrganisationId?: string;
}

const STATUS_LABEL = { ACTIVE: 'Active', CANCELLED: 'Cancelled' } as const;

/**
 * The platform's holidays, in date order. The region takes focus so a keyboard user can scroll a
 * wide table. A cancelled holiday offers no action: the platform refuses a change to it (409).
 */
export function MarketHolidayTable({
  holidays,
  canManage,
  contextOrganisationId,
}: MarketHolidayTableProps) {
  return (
    <Box role="region" aria-label="Market holidays table" tabIndex={0} sx={{ overflowX: 'auto' }}>
      <Table size="small" aria-label="Market holidays">
        <TableHead>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>Market</TableCell>
            <TableCell>Holiday</TableCell>
            <TableCell>Source</TableCell>
            <TableCell>Status</TableCell>
            {canManage && <TableCell align="right">Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {holidays.map((holiday) => (
            <TableRow key={holiday.id}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(holiday.holidayDate, 'short')}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {countryLabel(holiday.marketCode)}
              </TableCell>
              <TableCell>
                <Typography variant="body2">{holiday.name}</Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {holiday.sourceCitation}
                </Typography>
              </TableCell>
              <TableCell>
                <Chip
                  size="small"
                  label={STATUS_LABEL[holiday.status]}
                  color={holiday.status === 'ACTIVE' ? 'success' : 'default'}
                  variant="outlined"
                />
              </TableCell>
              {canManage && (
                <TableCell align="right">
                  {holidayCanChange(holiday.status, canManage) && (
                    <MarketHolidayRowActions
                      holidayId={holiday.id}
                      name={holiday.name}
                      marketLabel={countryLabel(holiday.marketCode)}
                      dateLabel={formatBusinessDate(holiday.holidayDate, 'short')}
                      contextOrganisationId={contextOrganisationId}
                    />
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}
