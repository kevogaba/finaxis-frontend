import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { CsvLayout } from '../file-layout-contract';
import { MEANING_LABELS } from '../file-layout-rules';

/** Which column of the file is which, on a layout's record. */
export function FileLayoutColumns({ columns }: { columns: CsvLayout['columns'] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Columns table">
      <Table aria-label="Columns" sx={{ minWidth: 420 }}>
        <TableHead>
          <TableRow>
            <TableCell>Column in the file</TableCell>
            <TableCell>What it is</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {columns.map(({ meaning, header, position, text }, index) => (
            <TableRow key={header ?? position ?? index}>
              <TableCell>{header ?? `Column ${String(position ?? index + 1)}`}</TableCell>
              <TableCell>
                {text === null ? MEANING_LABELS[meaning] : `${MEANING_LABELS[meaning]}: ${text}`}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
