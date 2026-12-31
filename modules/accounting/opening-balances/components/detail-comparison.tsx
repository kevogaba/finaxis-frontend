import Alert from '@mui/material/Alert';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { formatAmount } from '@/lib/accounting/money';
import type { BranchDetail } from '../opening-detail';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What one comparison calls its two sides, such as the share capital line and its members' shares. */
export interface ComparisonWords {
  /** Names the table, e.g. `Share capital by branch`. */
  title: string;
  /** The column that counts accounts, or `null` where nobody counts them. */
  accounts: string | null;
  /** The detail, as a column and in a sentence: `Members' shares`. */
  members: string;
  /** The batch's own line, as a column and in a sentence: `Share capital line`. */
  line: string;
}

interface DetailComparisonProps {
  words: ComparisonWords;
  rows: readonly BranchDetail[];
  branchLabel: (branchId: string | null) => string;
  currencyCode: string;
  /** Only `false` when the batch's own lines couldn't be read: the members' totals stand alone. */
  compared: boolean;
}

const inSentence = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/** The sentence over the table: whether the batch can be submitted as far as these go. */
function agreement(rows: readonly BranchDetail[], { members, line }: ComparisonWords) {
  const apart = rows.filter((row) => row.difference !== null).length;
  if (apart === 0) return null;
  const same = `${inSentence(line)} and its ${inSentence(members)} are the same amount.`;
  return apart === 1
    ? `One branch doesn't agree yet. The batch can be submitted once its ${same}`
    : `${String(apart)} branches don't agree yet. The batch can be submitted once each branch's ${same}`;
}

/** The batch's line of each branch beside what its members open with. Server Component. */
export function DetailComparison({
  words,
  rows,
  branchLabel,
  currencyCode,
  compared,
}: DetailComparisonProps) {
  const message = compared ? agreement(rows, words) : null;
  return (
    <>
      {compared && rows.length > 0 && (
        <Alert severity={message === null ? 'success' : 'warning'} role="note" sx={{ m: 4 }}>
          {message ?? `Every branch agrees with its ${inSentence(words.members)}.`}
        </Alert>
      )}
      <TableContainer tabIndex={0} role="region" aria-label={`${words.title} table`}>
        <Table aria-label={words.title} sx={{ minWidth: 640 }}>
          <TableHead>
            <TableRow>
              <TableCell>Branch</TableCell>
              {words.accounts !== null && <TableCell sx={NUMERIC}>{words.accounts}</TableCell>}
              <TableCell sx={NUMERIC}>{words.members}</TableCell>
              {compared && (
                <>
                  <TableCell sx={NUMERIC}>{words.line}</TableCell>
                  <TableCell sx={NUMERIC}>Difference</TableCell>
                </>
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.branchId ?? 'head-office'}>
                <TableCell>{branchLabel(row.branchId)}</TableCell>
                {words.accounts !== null && <TableCell sx={NUMERIC}>{row.accounts}</TableCell>}
                <TableCell sx={NUMERIC}>{formatAmount(row.members, currencyCode)}</TableCell>
                {compared && (
                  <>
                    <TableCell sx={NUMERIC}>{formatAmount(row.ledger, currencyCode)}</TableCell>
                    <TableCell sx={NUMERIC}>
                      {row.difference === null
                        ? 'None'
                        : `${formatAmount(row.difference, currencyCode)} ${
                            row.membersHigher ? 'too much' : 'missing'
                          }`}
                    </TableCell>
                  </>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  );
}
