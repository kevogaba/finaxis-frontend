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
import { formatInstant } from '@/lib/format';
import type { ExchangeRate } from '../rate-contract';
import { personLabel, RATES_PATH, rateText, rateTitle } from '../rate-rules';
import { ExchangeRateStatusChip } from './exchange-rate-status-chip';
import { SelectAllRates, SelectRate } from './rate-selection';

const NONE: ReadonlySet<string> = new Set();

interface ExchangeRatesTableProps {
  rates: readonly ExchangeRate[];
  /** User id to name; one that is missing reads "Another member". */
  names: ReadonlyMap<string, string>;
  callerId: string;
  timeZone: string;
  caption?: string;
  /** The rates that can be chosen, inside a `RateSelectionProvider`. None: no column for it. */
  selectable?: ReadonlySet<string>;
}

/** One page of rates, newest proposal first. Server Component: each rate's name links to its record. */
export function ExchangeRatesTable({
  rates,
  names,
  callerId,
  timeZone,
  caption = 'Exchange rates',
  selectable = NONE,
}: ExchangeRatesTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${caption} table`}>
      <Table aria-label={caption} sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            {selectable.size > 0 && (
              <TableCell padding="checkbox">
                <SelectAllRates />
              </TableCell>
            )}
            <TableCell>Rate for</TableCell>
            <TableCell>Rate</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Proposed by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rates.map((rate) => {
            const proposed = formatInstant(rate.proposedAt, timeZone);
            return (
              <TableRow key={rate.id}>
                {selectable.size > 0 && (
                  <TableCell padding="checkbox">
                    {selectable.has(rate.id) && (
                      <SelectRate rateId={rate.id} title={rateTitle(rate)} />
                    )}
                  </TableCell>
                )}
                <TableCell>
                  <Link
                    component={NextLink}
                    href={`${RATES_PATH}/${rate.id}`}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {rateTitle(rate)}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                  {rateText(rate)}
                </TableCell>
                <TableCell>
                  <ExchangeRateStatusChip status={rate.status} />
                </TableCell>
                <TableCell>
                  <Typography variant="body2">
                    {personLabel(rate.proposedBy, callerId, names)}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ display: 'block', color: 'text.secondary', whiteSpace: 'nowrap' }}
                  >
                    {proposed.date}, {proposed.time}
                  </Typography>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
