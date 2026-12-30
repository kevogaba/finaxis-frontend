'use client';

import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useController, type Control } from 'react-hook-form';
import { isPositiveAmount } from '@/lib/accounting/money';
import { formatCash } from '../../tills/till-rules';
import type { TakeCashValues } from '../take-cash-form';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

export interface SplitRow {
  name: string;
  /** What is due now. */
  due: string;
  accepts: string | null;
  /** Since when it is due, or where it is kept, when that isn't the till's branch. */
  note: string | null;
}

function SplitField({
  control,
  index,
  name,
}: {
  control: Control<TakeCashValues>;
  index: number;
  name: string;
}) {
  const { field, fieldState } = useController({ control, name: `parts.${index}.amount` });
  return (
    <TextField
      size="small"
      name={field.name}
      value={field.value}
      onChange={field.onChange}
      onBlur={field.onBlur}
      inputRef={field.ref}
      error={Boolean(fieldState.error)}
      helperText={fieldState.error?.message}
      autoComplete="off"
      slotProps={{ htmlInput: { 'aria-label': `This payment, ${name}`, maxLength: 24 } }}
    />
  );
}

/** What a payment goes to, a row for each. What the by-laws give nothing shows only while the split
 * is being changed. */
export function SplitTable({
  control,
  rows,
  amounts,
  changing,
  total,
  held,
  currencyCode,
}: {
  control: Control<TakeCashValues>;
  rows: readonly SplitRow[];
  amounts: readonly string[];
  changing: boolean;
  total: string;
  /** What is left over; `null` while more was given away than was paid. */
  held: string | null;
  currencyCode: string;
}) {
  const cash = (amount: string) => formatCash(amount, currencyCode);
  return (
    <TableContainer tabIndex={0} role="region" aria-label="What it pays table">
      <Table aria-label="What it pays">
        <TableHead>
          <TableRow>
            <TableCell>What it pays</TableCell>
            <TableCell sx={NUMERIC}>Due now</TableCell>
            <TableCell sx={NUMERIC}>This payment</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ name, due, note }, index) => {
            const amount = amounts[index] ?? '';
            // What is being typed may not be an amount yet; it shows in its field.
            const paid = !changing && amount !== '' && isPositiveAmount(amount);
            if (!changing && !paid && !isPositiveAmount(due)) return null;
            return (
              // Two may share a name, never a place.
              <TableRow key={index}>
                <TableCell component="th" scope="row">
                  {name}
                  {note !== null && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {note}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={NUMERIC}>{isPositiveAmount(due) ? cash(due) : '—'}</TableCell>
                <TableCell sx={{ ...NUMERIC, ...(changing && { width: 180 }) }}>
                  {changing ? (
                    <SplitField control={control} index={index} name={name} />
                  ) : paid ? (
                    cash(amount)
                  ) : (
                    '—'
                  )}
                </TableCell>
              </TableRow>
            );
          })}
          <TableRow>
            <TableCell component="th" scope="row">
              Left over
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                Held for the member
              </Typography>
            </TableCell>
            <TableCell sx={NUMERIC}>—</TableCell>
            <TableCell sx={NUMERIC}>
              <Box component="output">{held === null ? 'Too much given' : cash(held)}</Box>
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell component="th" scope="row" sx={{ fontWeight: 700 }}>
              Total
            </TableCell>
            <TableCell />
            <TableCell sx={{ ...NUMERIC, fontWeight: 700 }}>{cash(total)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </TableContainer>
  );
}
