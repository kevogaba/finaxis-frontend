import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatAmount, trimTrailingZeros } from '@/lib/accounting/money';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { DepositFamily } from '../../families';
import type { DepositOpeningLine } from '../deposit-opening-contract';
import { OPENING_WORDS } from '../deposit-opening-rules';
import { DepositOpeningRowActions } from './deposit-opening-row-actions';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

const day = (date: string | null) => (date === null ? '—' : formatBusinessDate(date, 'short'));
const money = (amount: string | null, currencyCode: string) =>
  amount === null ? '—' : formatAmount(amount, currencyCode);

/** What was agreed of a fixed or call deposit, in one line. */
const termText = (term: NonNullable<DepositOpeningLine['term']>) =>
  `${trimTrailingZeros(term.ratePercent)}% from ${day(term.placedOn)}${
    term.maturesOn === null ? '' : ` to ${day(term.maturesOn)}`
  }`;

interface DepositOpeningsTableProps {
  family: DepositFamily;
  batchId: string;
  lines: readonly DepositOpeningLine[];
  /** Names and numbers by member id; one the reader can't open shows a short id. */
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  branchLabel: (branchId: string) => string;
  /** Whether the reader may change the lines now. */
  editable: boolean;
  /** Where a savings line is edited. */
  editHref: (line: DepositOpeningLine) => string | null;
  contextOrganisationId: string;
}

/** One page of what the family's accounts open with. Server Component. */
export function DepositOpeningsTable({
  family,
  batchId,
  lines,
  members,
  branchLabel,
  editable,
  editHref,
  contextOrganisationId,
}: DepositOpeningsTableProps) {
  const { title } = OPENING_WORDS[family];
  const savings = family === 'savings';
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${title} table`}>
      <Table aria-label={title} sx={{ minWidth: savings ? 960 : 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            {savings && <TableCell>Old account</TableCell>}
            <TableCell>Product</TableCell>
            <TableCell>Branch</TableCell>
            {savings && <TableCell>Last used</TableCell>}
            <TableCell sx={NUMERIC}>Balance</TableCell>
            <TableCell sx={NUMERIC}>{savings ? 'Interest owed' : 'Each month'}</TableCell>
            {editable && <TableCell sx={{ textAlign: 'right' }}>Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => {
            const member = members.get(line.memberId);
            const name = member?.displayName ?? `Member ${shortId(line.memberId)}`;
            const under = [
              member?.memberNumber,
              line.accountNumber && `Account ${line.accountNumber}`,
            ].filter(Boolean);
            return (
              <TableRow key={`${line.memberId}:${line.productId}:${line.oldAccountNumber ?? ''}`}>
                <TableCell>
                  {name}
                  {under.length > 0 && (
                    <Typography
                      variant="body2"
                      sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}
                    >
                      {under.join(' · ')}
                    </Typography>
                  )}
                </TableCell>
                {savings && <TableCell>{line.oldAccountNumber}</TableCell>}
                <TableCell>
                  {line.productCode}
                  {line.term && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {termText(line.term)}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{branchLabel(line.branchId)}</TableCell>
                {savings && <TableCell>{day(line.lastActivityOn)}</TableCell>}
                <TableCell sx={NUMERIC}>{money(line.amount, line.currencyCode)}</TableCell>
                <TableCell sx={NUMERIC}>
                  {money(savings ? line.accruedInterest : line.monthlyAmount, line.currencyCode)}
                </TableCell>
                {editable && (
                  <TableCell sx={{ textAlign: 'right' }}>
                    <DepositOpeningRowActions
                      family={family}
                      batchId={batchId}
                      memberId={line.memberId}
                      productId={line.productId}
                      oldAccountNumber={line.oldAccountNumber}
                      name={name}
                      productCode={line.productCode}
                      currencyCode={line.currencyCode}
                      amount={line.amount}
                      monthlyAmount={line.monthlyAmount ?? ''}
                      editHref={editHref(line)}
                      contextOrganisationId={contextOrganisationId}
                    />
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
