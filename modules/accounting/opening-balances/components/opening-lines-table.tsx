import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatAmount, trimToMinorUnit } from '@/lib/accounting/money';
import { shortId } from '@/lib/format';
import type { OpeningLine } from '../opening-contract';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface OpeningLinesTableProps {
  lines: readonly OpeningLine[];
  /** The account of each line by id; a missing one shows a short id. */
  accounts: Readonly<Record<string, { code: string; name: string } | undefined>>;
  /** Branch names by id; a missing one shows a short id. */
  branchNames: ReadonlyMap<string, string>;
  functionalCurrency: string;
}

/** One page of a batch's lines. Each amount sits on its side, in the line's own currency. */
export function OpeningLinesTable({
  lines,
  accounts,
  branchNames,
  functionalCurrency,
}: OpeningLinesTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Opening balance lines table">
      <Table aria-label="Opening balance lines" sx={{ minWidth: 920 }}>
        <TableHead>
          <TableRow>
            <TableCell>Line</TableCell>
            <TableCell>Account</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell sx={NUMERIC}>Debit</TableCell>
            <TableCell sx={NUMERIC}>Credit</TableCell>
            <TableCell sx={NUMERIC}>Rate</TableCell>
            <TableCell sx={NUMERIC}>{`Value in ${functionalCurrency}`}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => {
            const account = accounts[line.accountId];
            const amount = formatAmount(line.amount, line.currency);
            return (
              <TableRow key={line.lineNumber}>
                <TableCell>{line.lineNumber}</TableCell>
                <TableCell>
                  {account
                    ? `${account.code} · ${account.name}`
                    : `Account ${shortId(line.accountId)}`}
                  {line.subledgerItemCount !== null && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {`Sub-ledger items: ${String(line.subledgerItemCount)}`}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  {line.branchId === null
                    ? 'Head office'
                    : (branchNames.get(line.branchId) ?? `Branch ${shortId(line.branchId)}`)}
                </TableCell>
                <TableCell sx={NUMERIC}>{line.side === 'DEBIT' ? amount : ''}</TableCell>
                <TableCell sx={NUMERIC}>{line.side === 'CREDIT' ? amount : ''}</TableCell>
                <TableCell sx={NUMERIC}>
                  {line.currency === functionalCurrency ? '—' : line.exchangeRate}
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {formatAmount(
                    trimToMinorUnit(line.functionalAmount, functionalCurrency),
                    functionalCurrency,
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
