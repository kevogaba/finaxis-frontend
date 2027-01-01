import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { formatAmount, trimTrailingZeros } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { LoanOpeningLine } from '../loan-opening-contract';
import { RemoveLoanButton } from './remove-loan-button';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;
const SECOND_LINE = { color: 'text.secondary' } as const;

const day = (date: string) => formatBusinessDate(date, 'short');

/** What is left to pay, in one line. */
const aheadText = ({ instalmentsLeft, nextDueOn }: LoanOpeningLine) =>
  instalmentsLeft === 0 || nextDueOn === null
    ? 'None'
    : `${String(instalmentsLeft)}, next on ${day(nextDueOn)}`;

interface LoanOpeningsTableProps {
  batchId: string;
  lines: readonly LoanOpeningLine[];
  /** Names and numbers by member id; one the reader can't open shows a short id. */
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  branchLabel: (branchId: string) => string;
  /** Whether the reader may change the loans now. */
  editable: boolean;
  editHref: (line: LoanOpeningLine) => string;
  contextOrganisationId: string;
}

/** One page of the loans a batch opens. Server Component. */
export function LoanOpeningsTable({
  batchId,
  lines,
  members,
  branchLabel,
  editable,
  editHref,
  contextOrganisationId,
}: LoanOpeningsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Loans table">
      <Table aria-label="Loans" sx={{ minWidth: 1000 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Loan</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell sx={NUMERIC}>Still owed</TableCell>
            <TableCell sx={NUMERIC}>Interest owed</TableCell>
            <TableCell>Late since</TableCell>
            <TableCell>Payments left</TableCell>
            {editable && <TableCell sx={{ textAlign: 'right' }}>Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => {
            const member = members.get(line.memberId);
            const name = member?.displayName ?? `Member ${shortId(line.memberId)}`;
            return (
              <TableRow key={line.oldLoanNumber}>
                <TableCell>
                  {name}
                  {member?.memberNumber && (
                    <Typography variant="body2" sx={{ ...SECOND_LINE, whiteSpace: 'nowrap' }}>
                      {member.memberNumber}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  {line.oldLoanNumber}
                  <Typography variant="body2" sx={SECOND_LINE}>
                    {`${line.productCode}, ${trimTrailingZeros(line.annualRate)}% a year`}
                  </Typography>
                </TableCell>
                <TableCell>{branchLabel(line.branchId)}</TableCell>
                <TableCell sx={NUMERIC}>
                  {formatAmount(line.principal, line.currencyCode)}
                  <Typography variant="body2" sx={SECOND_LINE}>
                    {`of ${formatAmount(line.originalPrincipal, line.currencyCode)}`}
                  </Typography>
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {formatAmount(line.accruedInterest, line.currencyCode)}
                </TableCell>
                <TableCell>{line.overdueSince === null ? '—' : day(line.overdueSince)}</TableCell>
                <TableCell>{aheadText(line)}</TableCell>
                {editable && (
                  <TableCell sx={{ textAlign: 'right' }}>
                    <Box sx={{ display: 'inline-flex', gap: 1 }}>
                      <Button
                        size="small"
                        component={NextLink}
                        href={editHref(line)}
                        aria-label={`Edit ${name}, ${line.oldLoanNumber}`}
                      >
                        Edit
                      </Button>
                      <RemoveLoanButton
                        line={{
                          batchId,
                          memberId: line.memberId,
                          productId: line.productId,
                          oldLoanNumber: line.oldLoanNumber,
                          paidOutOn: fromWireDate(line.paidOutOn),
                        }}
                        name={name}
                        contextOrganisationId={contextOrganisationId}
                      />
                    </Box>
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
