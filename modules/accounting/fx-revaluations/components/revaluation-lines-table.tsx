import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { formatSignedAmount, trimToMinorUnit, trimTrailingZeros } from '@/lib/accounting/money';
import { shortId } from '@/lib/format';
import { ScrollRegion } from '../../reports/components/scroll-region';
import type { RevaluationLine } from '../revaluation-contract';
import { adjustmentText } from '../revaluation-rules';

interface RevaluationLinesTableProps {
  caption: string;
  lines: readonly RevaluationLine[];
  functionalCurrency: string;
  /** Account id to code and name. The preview's lines carry their own code. */
  accounts: Readonly<Record<string, { code: string; name: string }>>;
  branchNames: ReadonlyMap<string, string>;
  canOpenAccounts: boolean;
  /** Set for a run whose reader may open the posted journals: adds the Journal column. */
  showJournals?: boolean;
}

const NUMBER_SX = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

/** The revalued balances: one row for each account and branch, with the rate and the gain or loss. */
export function RevaluationLinesTable({
  caption,
  lines,
  functionalCurrency,
  accounts,
  branchNames,
  canOpenAccounts,
  showJournals = false,
}: RevaluationLinesTableProps) {
  const amount = (value: string, currency: string) =>
    formatSignedAmount(trimToMinorUnit(value, currency), currency);
  return (
    <ScrollRegion label={`${caption} table`}>
      <Table aria-label={caption} sx={{ minWidth: 980 }}>
        <TableHead>
          <TableRow>
            <TableCell>Account</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell align="right">Foreign balance</TableCell>
            <TableCell align="right">Closing rate</TableCell>
            <TableCell align="right">{functionalCurrency} before</TableCell>
            <TableCell align="right">{functionalCurrency} at closing rate</TableCell>
            <TableCell align="right">Gain or loss</TableCell>
            {showJournals && <TableCell>Journal</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => {
            const account = accounts[line.accountId];
            const code = line.accountCode ?? account?.code ?? `Account ${shortId(line.accountId)}`;
            return (
              <TableRow key={`${line.accountId}:${line.branchId ?? 'none'}`}>
                <TableCell component="th" scope="row">
                  {canOpenAccounts ? (
                    <Link
                      component={NextLink}
                      href={`/accounting/accounts/${line.accountId}`}
                      variant="body2"
                      sx={{ fontWeight: 700 }}
                    >
                      {code}
                    </Link>
                  ) : (
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {code}
                    </Typography>
                  )}
                  {account && (
                    <Typography
                      variant="caption"
                      sx={{ display: 'block', color: 'text.secondary' }}
                    >
                      {account.name}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  {line.branchId === null
                    ? 'No branch (institution level)'
                    : (branchNames.get(line.branchId) ?? `Branch ${shortId(line.branchId)}`)}
                </TableCell>
                <TableCell align="right" sx={NUMBER_SX}>
                  {amount(line.foreignBalance, line.currencyCode)}
                </TableCell>
                <TableCell align="right" sx={NUMBER_SX}>
                  {line.closingRate === null
                    ? 'No rate'
                    : `${trimTrailingZeros(line.closingRate)} ${functionalCurrency} per 1 ${line.currencyCode}`}
                </TableCell>
                <TableCell align="right" sx={NUMBER_SX}>
                  {amount(line.functionalBalance, functionalCurrency)}
                </TableCell>
                <TableCell align="right" sx={NUMBER_SX}>
                  {line.targetFunctional === null
                    ? 'Not known yet'
                    : amount(line.targetFunctional, functionalCurrency)}
                </TableCell>
                <TableCell align="right" sx={NUMBER_SX}>
                  {line.adjustmentFunctional === null
                    ? 'Not known yet'
                    : adjustmentText(line.adjustmentFunctional, functionalCurrency)}
                </TableCell>
                {showJournals && (
                  <TableCell>
                    {line.journalEntryId === null ? (
                      'None'
                    ) : (
                      <Link
                        component={NextLink}
                        href={`/accounting/journals/${line.journalEntryId}`}
                        variant="body2"
                        aria-label={`View journal for ${code}`}
                      >
                        View journal
                      </Link>
                    )}
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </ScrollRegion>
  );
}
