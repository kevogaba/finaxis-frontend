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
import { formatBusinessDate, formatInstant } from '@/lib/format';
import { lateness } from '../../differences/difference-rules';
import { formatCash } from '../../tills/till-rules';
import type { Movement, MovementEnd } from '../movement-contract';
import {
  daysOverdue,
  MOVEMENT_LABELS,
  MOVEMENT_TONES,
  movementPath,
  type Place,
} from '../movement-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** Money between vaults, bank accounts and floats, the newest request first. */
export function MovementTable({
  movements,
  place,
  person,
  timeZone,
  today,
}: {
  movements: readonly Movement[];
  place: (end: MovementEnd) => Place;
  person: (id: string) => string;
  timeZone: string;
  /** Today's business date, `yyyy-mm-dd`. */
  today: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="To and from the bank table">
      <Table aria-label="To and from the bank" sx={{ minWidth: 900 }}>
        <TableHead>
          <TableRow>
            <TableCell>Asked</TableCell>
            <TableCell>From</TableCell>
            <TableCell>To</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Expected</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {movements.map((movement) => {
            const { date, time } = formatInstant(movement.requestedAt, timeZone);
            const late = daysOverdue(movement, today);
            return (
              <TableRow key={movement.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={movementPath(movement.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {date} · {time}
                    <LinkPendingIndicator />
                  </Link>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {person(movement.requestedBy)}
                  </Typography>
                </TableCell>
                <TableCell>{place(movement.from).name}</TableCell>
                <TableCell>{place(movement.to).name}</TableCell>
                <TableCell sx={NUMERIC}>
                  {formatCash(movement.amount, movement.currencyCode)}
                </TableCell>
                <TableCell>
                  {formatBusinessDate(movement.expectedOn, 'short')}
                  {late > 0 && (
                    <Typography variant="body2" sx={{ color: 'error.main', fontWeight: 600 }}>
                      {lateness(late)}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <StatusChip
                    value={movement.status}
                    label={MOVEMENT_LABELS[movement.status]}
                    tone={MOVEMENT_TONES[movement.status]}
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
