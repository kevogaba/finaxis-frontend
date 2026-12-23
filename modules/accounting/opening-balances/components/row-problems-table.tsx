import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';

export interface RowProblemEntry {
  row: number;
  message: string;
  /** A control that takes the reader to the row, where the row is on the page. */
  action?: ReactNode;
}

interface RowProblemsTableProps {
  /** "Line" in the editor; "Row" for a file, as its spreadsheet numbers them. */
  rowLabel: 'Line' | 'Row';
  problems: readonly RowProblemEntry[];
  /** Rows with a problem beyond the ones listed. */
  more: number;
}

/** The rows that were refused, each with what is wrong and what to do. */
export function RowProblemsTable({ rowLabel, problems, more }: RowProblemsTableProps) {
  const caption = `${rowLabel}s to correct`;
  const plural = rowLabel === 'Line' ? 'lines' : 'rows';
  const withActions = problems.some((problem) => problem.action !== undefined);
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <TableContainer
        tabIndex={0}
        role="region"
        aria-label={`${caption} table`}
        sx={{ maxHeight: 360, border: 1, borderColor: 'divider', borderRadius: 2 }}
      >
        <Table size="small" stickyHeader aria-label={caption}>
          <TableHead>
            <TableRow>
              <TableCell>{rowLabel}</TableCell>
              <TableCell>Problem</TableCell>
              {withActions && <TableCell>Action</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {problems.map((problem, index) => (
              <TableRow key={`${String(problem.row)}-${String(index)}`}>
                <TableCell>{problem.row}</TableCell>
                <TableCell>{problem.message}</TableCell>
                {withActions && <TableCell>{problem.action}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {more > 0 && (
        <Typography variant="body2">
          {more === 1
            ? `1 more ${rowLabel.toLowerCase()} has a problem. Correct these first, then try again to see it.`
            : `${String(more)} more ${plural} have problems. Correct these first, then try again to see them.`}
        </Typography>
      )}
    </Box>
  );
}
