import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatDecimal, trimToMinorUnit, trimTrailingZeros } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import type { StatementLine } from '../statement-contract';
import { LINE_RESULT_LABELS, LINE_TONES } from '../statement-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What the bank or the mobile money service wrote on each line, and what it turned out to be. */
export function LineTable({
  lines,
  currencyCode,
}: {
  lines: readonly StatementLine[];
  /** `null` when the account can't be read. */
  currencyCode: string | null;
}) {
  const unit = currencyCode === null ? '' : ` (${currencyCode})`;
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Lines of the statement table">
      <Table aria-label="Lines of the statement" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Booked</TableCell>
            <TableCell>What it says</TableCell>
            <TableCell sx={NUMERIC}>{`In${unit}`}</TableCell>
            <TableCell sx={NUMERIC}>{`Out${unit}`}</TableCell>
            <TableCell>Result</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => {
            const amount = formatDecimal(
              currencyCode === null
                ? trimTrailingZeros(line.amount)
                : trimToMinorUnit(line.amount, currencyCode),
            );
            const [title, ...rest] = [
              line.details,
              line.counterparty,
              line.reference,
              line.memberNumber && `Member number given: ${line.memberNumber}`,
            ].filter(Boolean);
            return (
              <TableRow key={line.id}>
                <TableCell>{formatBusinessDate(line.bookedOn, 'short')}</TableCell>
                <TableCell component="th" scope="row">
                  {title ?? `Line ${line.lineNumber}`}
                  {rest.length > 0 && (
                    <Typography
                      variant="body2"
                      sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}
                    >
                      {rest.join(' · ')}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={NUMERIC}>{line.direction === 'IN' ? amount : ''}</TableCell>
                <TableCell sx={NUMERIC}>{line.direction === 'OUT' ? amount : ''}</TableCell>
                <TableCell>
                  <StatusChip
                    value={line.result}
                    label={LINE_RESULT_LABELS[line.result]}
                    tone={LINE_TONES[line.result]}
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
