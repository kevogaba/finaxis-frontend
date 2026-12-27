import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import NextLink from '@/components/navigation/next-link';
import { absoluteAmount, compareAmounts } from '@/lib/accounting/money';
import { formatInstant, shortId } from '@/lib/format';
import { transferPath } from '../../transfers/transfer-rules';
import type { MovementType, TillMovement } from '../till-contract';
import { formatCash } from '../till-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

const LABELS: Record<MovementType, string> = {
  RECEIPT: 'Receipt',
  PAYOUT: 'Payout',
  TRANSFER_IN: 'Cash received',
  TRANSFER_OUT: 'Cash sent',
  OVER: 'Counted over',
  SHORT: 'Counted short',
  OPENING: 'Opening cash',
  REVERSAL: 'Undone',
};

/** One page of the cash in and out of somebody's day, the newest first. */
export function MovementsTable({
  movements,
  currencyCode,
  members,
  timeZone,
}: {
  movements: readonly TillMovement[];
  currencyCode: string;
  /** Names by member id; one the reader can't open shows a short id. */
  members: ReadonlyMap<string, { displayName: string }>;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Cash in and out table">
      <Table aria-label="Cash in and out" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Time</TableCell>
            <TableCell>What</TableCell>
            <TableCell>Member</TableCell>
            <TableCell sx={NUMERIC}>In</TableCell>
            <TableCell sx={NUMERIC}>Out</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {movements.map(({ id, type, amount, origin, at }) => {
            const inward = compareAmounts(amount, '0') > 0;
            const cash = formatCash(absoluteAmount(amount), currencyCode);
            const what = `${LABELS[type]}${origin?.number ? ` ${origin.number}` : ''}`;
            return (
              <TableRow key={id}>
                <TableCell>{formatInstant(at, timeZone).time}</TableCell>
                <TableCell component="th" scope="row">
                  {origin?.type === 'CASH_TRANSFER' ? (
                    <Link component={NextLink} href={transferPath(origin.id)} variant="body2">
                      {what}
                    </Link>
                  ) : (
                    what
                  )}
                </TableCell>
                <TableCell>
                  {origin?.memberId
                    ? (members.get(origin.memberId)?.displayName ??
                      `Member ${shortId(origin.memberId)}`)
                    : '—'}
                </TableCell>
                <TableCell sx={NUMERIC}>{inward ? cash : '—'}</TableCell>
                <TableCell sx={NUMERIC}>{inward ? '—' : cash}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
