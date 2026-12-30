import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatInstant } from '@/lib/format';
import type { Till } from '../../tills/till-contract';
import { formatCash } from '../../tills/till-rules';
import type { CashTransfer } from '../transfer-contract';
import { tillLabel, TRANSFER_STATUS_LABELS, TRANSFER_TONES, transferPath } from '../transfer-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** Cash between tills, the newest request first. */
export function TransferTable({
  transfers,
  tills,
  person,
  timeZone,
  label = 'Cash between tills',
}: {
  transfers: readonly CashTransfer[];
  tills: ReadonlyMap<string, Till>;
  person: (id: string) => string;
  timeZone: string;
  label?: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Asked</TableCell>
            <TableCell>From</TableCell>
            <TableCell>To</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {transfers.map((transfer) => {
            const { date, time } = formatInstant(transfer.requestedAt, timeZone);
            return (
              <TableRow key={transfer.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={transferPath(transfer.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {date} · {time}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>{tillLabel(tills.get(transfer.fromTillId))}</TableCell>
                <TableCell>{tillLabel(tills.get(transfer.toTillId))}</TableCell>
                <TableCell sx={NUMERIC}>
                  {formatCash(transfer.amount, transfer.currencyCode)}
                </TableCell>
                <TableCell>{person(transfer.requestedBy)}</TableCell>
                <TableCell>
                  <StatusChip
                    value={transfer.status}
                    label={TRANSFER_STATUS_LABELS[transfer.status]}
                    tone={TRANSFER_TONES[transfer.status]}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
