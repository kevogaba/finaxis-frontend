import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import { OPENING_CSV_COLUMNS } from '../opening-csv';

const COLUMN_HELP: Readonly<Record<(typeof OPENING_CSV_COLUMNS)[number], string>> = {
  account_code: "The account's code, exactly as in the chart of accounts.",
  branch_code: "The branch's code, or blank for the head office.",
  currency: "The account's own currency, such as KES.",
  direction: 'DEBIT or CREDIT, in capitals.',
  amount: 'Above zero, in plain digits: 1500.25. No commas or symbols.',
  exchange_rate:
    'For a foreign-currency account, how many units of the functional currency one unit buys. Otherwise blank.',
  subledger_item_count: 'Blank, or a whole number above zero.',
};

/** What the file must look like. Server Component. */
export function OpeningCsvGuide() {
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
            {OPENING_CSV_COLUMNS.map((column) => (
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
        {[
          'Separate the columns with commas and keep the first row as it is in the template.',
          "Don't use quotation marks, or commas inside a value.",
          'Use one line for each account and branch, up to 2,000 lines.',
          "Use a control account only for share capital, member deposits, savings, interest owed on savings, loans, interest owed on loans and teller cash, one line for each branch. The Members' shares, Member deposits, Savings and Loans tabs hold what each member has or owes, and the first count of the tills is the detail of teller cash.",
        ].map((note) => (
          <Typography key={note} component="li" variant="body2">
            {note}
          </Typography>
        ))}
      </Box>
    </SectionCard>
  );
}
