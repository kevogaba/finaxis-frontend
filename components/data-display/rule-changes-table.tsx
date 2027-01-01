import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { RuleChange } from '@/lib/rule-changes';

interface RuleChangesTableProps {
  changes: readonly RuleChange[];
  /** What the table is called. */
  label?: string;
  /** What its rows are. */
  subject?: string;
  /** What the last column holds. */
  afterLabel?: string;
}

/** What approving a version changes, beside the approved rules. */
export function RuleChangesTable({
  changes,
  label = 'What changes',
  subject = 'Rule',
  afterLabel = 'After approval',
}: RuleChangesTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>{subject}</TableCell>
            <TableCell>Now</TableCell>
            <TableCell>{afterLabel}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {changes.map(({ label: row, before, after }) => (
            <TableRow key={row}>
              <TableCell component="th" scope="row">
                {row}
              </TableCell>
              <TableCell>{before}</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>{after}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
