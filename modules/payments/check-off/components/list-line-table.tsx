import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { compareAmounts } from '@/lib/accounting/money';
import { shortId } from '@/lib/format';
import { formatCash } from '../../tills/till-rules';
import { EXCLUSION_LABELS } from '../cycle-rules';
import type { NamedListLine } from '../cycle-service';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What each member should pay, one line for each thing, or who was left out and why. */
export function ListLineTable({
  lines,
  members,
  leftOut,
  currencyCode,
}: {
  lines: readonly NamedListLine[];
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  leftOut: boolean;
  currencyCode: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="List table">
      <Table aria-label="List" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            {leftOut ? (
              <TableCell>Why</TableCell>
            ) : (
              <>
                <TableCell>For</TableCell>
                <TableCell sx={NUMERIC}>Overdue</TableCell>
                <TableCell sx={NUMERIC}>To deduct</TableCell>
              </>
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map(({ memberId, payment, pays, amount, overdue, exclusion }) => {
            const member = members.get(memberId);
            return (
              <TableRow key={`${memberId}:${pays?.type ?? ''}:${pays?.reference ?? ''}`}>
                <TableCell component="th" scope="row">
                  {member?.displayName ?? `Member ${shortId(memberId)}`}
                  {member?.memberNumber && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {member.memberNumber}
                    </Typography>
                  )}
                </TableCell>
                {leftOut ? (
                  <TableCell>{exclusion === null ? '—' : EXCLUSION_LABELS[exclusion]}</TableCell>
                ) : (
                  <>
                    <TableCell>{payment}</TableCell>
                    <TableCell sx={NUMERIC}>
                      {compareAmounts(overdue, '0') === 0 ? '—' : formatCash(overdue, currencyCode)}
                    </TableCell>
                    <TableCell sx={NUMERIC}>{formatCash(amount, currencyCode)}</TableCell>
                  </>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
