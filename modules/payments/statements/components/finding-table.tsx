import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { StatementFinding } from '../statement-contract';
import { explainFinding } from '../statement-rules';

/** Why a file was not accepted, line by line. The platform keeps nothing of what the lines said. */
export function FindingTable({
  findings,
  explain = explainFinding,
}: {
  findings: readonly StatementFinding[];
  explain?: typeof explainFinding;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="What is wrong table">
      <Table aria-label="What is wrong" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Line</TableCell>
            <TableCell>Problem</TableCell>
            <TableCell>What to do</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {findings.map(({ line, code }) => {
            const [problem, remedy] = explain(code);
            return (
              <TableRow key={`${line}-${code}`}>
                <TableCell>{line === 0 ? 'The whole file' : line}</TableCell>
                <TableCell component="th" scope="row">
                  {problem}
                </TableCell>
                <TableCell>{remedy}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
