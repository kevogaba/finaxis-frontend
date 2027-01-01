import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { RuleChange } from '@/lib/rule-changes';

/** What approving a version changes, beside the approved rules. */
export function RuleChangesTable({ changes }: { changes: readonly RuleChange[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="What changes table">
      <Table aria-label="What changes" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Rule</TableCell>
            <TableCell>Now</TableCell>
            <TableCell>After approval</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {changes.map(({ label, before, after }) => (
            <TableRow key={label}>
              <TableCell component="th" scope="row">
                {label}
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
