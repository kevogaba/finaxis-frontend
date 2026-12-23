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
import { ExchangeRateStatusChip } from '../../exchange-rates/components/exchange-rate-status-chip';
import { personLabel } from '../../exchange-rates/rate-rules';
import type { Threshold } from '../threshold-contract';
import { THRESHOLDS_PATH, thresholdText, thresholdTitle } from '../threshold-rules';

interface ThresholdsTableProps {
  thresholds: readonly Threshold[];
  functionalCurrency: string | null;
  /** User id to name; one that is missing reads "Another member". */
  names: ReadonlyMap<string, string>;
  callerId: string;
  timeZone: string;
}

/** One page of thresholds, newest proposal first. Server Component. */
export function ThresholdsTable({
  thresholds,
  functionalCurrency,
  names,
  callerId,
  timeZone,
}: ThresholdsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Thresholds table">
      <Table aria-label="Thresholds" sx={{ minWidth: 680 }}>
        <TableHead>
          <TableRow>
            <TableCell>Threshold</TableCell>
            <TableCell align="right">Over when more than</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Proposed by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {thresholds.map((threshold) => {
            const proposed = formatInstant(threshold.proposedAt, timeZone);
            return (
              <TableRow key={threshold.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={`${THRESHOLDS_PATH}/${threshold.id}`}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {thresholdTitle(threshold)}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell
                  align="right"
                  sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
                >
                  {thresholdText(threshold.amount, functionalCurrency)}
                </TableCell>
                <TableCell>
                  <ExchangeRateStatusChip status={threshold.status} />
                </TableCell>
                <TableCell>
                  <Typography variant="body2">
                    {personLabel(threshold.proposedBy, callerId, names)}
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
