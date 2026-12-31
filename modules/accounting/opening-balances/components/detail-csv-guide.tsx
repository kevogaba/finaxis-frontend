import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';

const COMMON_NOTES = [
  'Separate the columns with commas and keep the first row as it is in the template.',
  "Don't use quotation marks, or commas inside a value.",
];

interface DetailCsvGuideProps {
  /** Each column in the file's order, with what to put in it. */
  columns: readonly (readonly [column: string, help: string])[];
  notes: readonly string[];
}

/** What a file of members' balances must look like. Server Component. */
export function DetailCsvGuide({ columns, notes }: DetailCsvGuideProps) {
  return (
    <SectionCard title="What the file needs">
      <TableContainer tabIndex={0} role="region" aria-label="Columns of the file table">
        <Table aria-label="Columns of the file" size="small">
          <TableHead>
            <TableRow>
              <TableCell>Column</TableCell>
              <TableCell>What to put in it</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {columns.map(([column, help]) => (
              <TableRow key={column}>
                <TableCell
                  sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere', minWidth: 190 }}
                >
                  {column}
                </TableCell>
                <TableCell>{help}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Box
        component="ul"
        sx={{ m: 0, py: 4, pl: 8, pr: 4, display: 'grid', gap: 1, listStyle: 'disc' }}
      >
        {[...COMMON_NOTES, ...notes].map((note) => (
          <Typography key={note} component="li" variant="body2">
            {note}
          </Typography>
        ))}
      </Box>
    </SectionCard>
  );
}
