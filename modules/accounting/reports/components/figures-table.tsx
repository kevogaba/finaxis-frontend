import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableFooter from '@mui/material/TableFooter';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatAmount } from '@/lib/accounting/money';
import { CAPTION_SR_ONLY } from './caption-sr-only';
import { ScrollRegion } from './scroll-region';

export interface FiguresRow {
  key: string;
  label: string;
  /** One amount per column, signed as the platform sends it. */
  amounts: readonly string[];
  /** A subtotal inside the table. */
  strong?: boolean;
}

interface FiguresTableProps {
  caption: string;
  /** The heading of the first column, which names the rows. */
  rowHeading: string;
  columns: readonly { key: string; label: string }[];
  rows: readonly FiguresRow[];
  total: Omit<FiguresRow, 'key' | 'strong'>;
  /** Shown in place of the rows when there are none. */
  emptyText?: string;
  currency: string;
}

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const BOLD = { fontWeight: 700 };

/** Rows of a statement that name no account, with one or more columns of amounts and a last total. */
export function FiguresTable({
  caption,
  rowHeading,
  columns,
  rows,
  total,
  emptyText,
  currency,
}: FiguresTableProps) {
  // One or two columns keep their width, so they line up from one section to the next.
  const heading = {
    textAlign: 'right',
    whiteSpace: 'normal',
    ...(columns.length > 2 ? { minWidth: 120 } : { width: { md: '28%' } }),
  };
  const amounts = (values: readonly string[], style: object) =>
    columns.map((column, index) => (
      <TableCell key={column.key} sx={{ ...NUMERIC, ...style }}>
        {formatAmount(values[index] ?? '0', currency)}
      </TableCell>
    ));

  return (
    <ScrollRegion label={`${caption} table`}>
      <Table size="small" sx={{ minWidth: 360 }}>
        <Box component="caption" sx={CAPTION_SR_ONLY}>
          {caption}
        </Box>
        <TableHead>
          <TableRow>
            <TableCell component="th" scope="col">
              {rowHeading}
            </TableCell>
            {columns.map((column) => (
              <TableCell key={column.key} component="th" scope="col" sx={heading}>
                {column.label}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={columns.length + 1}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {emptyText}
                </Typography>
              </TableCell>
            </TableRow>
          )}
          {rows.map((row) => (
            <TableRow key={row.key}>
              <TableCell component="th" scope="row" sx={row.strong ? BOLD : undefined}>
                {row.label}
              </TableCell>
              {amounts(row.amounts, row.strong ? BOLD : {})}
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell component="th" scope="row" sx={BOLD}>
              {total.label}
            </TableCell>
            {amounts(total.amounts, BOLD)}
          </TableRow>
        </TableFooter>
      </Table>
    </ScrollRegion>
  );
}
