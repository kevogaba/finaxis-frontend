import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import { SHARES_CSV_COLUMNS } from '../opening-shares-csv';

const COLUMN_HELP: Readonly<Record<(typeof SHARES_CSV_COLUMNS)[number], string>> = {
  member_number: "The member's number, exactly as on their record. They must be admitted.",
  product_code: "The share product's code, such as ORDINARY.",
  amount: 'All they had paid by the opening date, in plain digits: 1500.00. 0 takes them out.',
  first_paid_on: "When they first paid, as 14-02-2019, or blank if it isn't known.",
};

const NOTES = [
  'Separate the columns with commas and keep the first row as it is in the template.',
  "Don't use quotation marks, or commas inside a value.",
  'Use one row for each member and product, up to 2,000 rows. Load several files for more members.',
  "A row replaces what is already here for the same member and product. Everyone who isn't in the file stays as they are.",
];

/** What the file of members' shares must look like. Server Component. */
export function SharesCsvGuide() {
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
            {SHARES_CSV_COLUMNS.map((column) => (
              <TableRow key={column}>
                <TableCell
                  sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere', minWidth: 130 }}
                >
                  {column}
                </TableCell>
                <TableCell>{COLUMN_HELP[column]}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Box
        component="ul"
        sx={{ m: 0, py: 4, pl: 8, pr: 4, display: 'grid', gap: 1, listStyle: 'disc' }}
      >
        {NOTES.map((note) => (
          <Typography key={note} component="li" variant="body2">
            {note}
          </Typography>
        ))}
      </Box>
    </SectionCard>
  );
}
