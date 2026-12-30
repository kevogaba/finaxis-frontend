import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableFooter from '@mui/material/TableFooter';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { compareAmounts, sumAmounts } from '@/lib/accounting/money';
import { formatInstant, shortId } from '@/lib/format';
import { receiptPath } from '../../receipts/receipt-rules';
import { formatCash } from '../../tills/till-rules';
import type { DifferenceTotal, Remittance, RemittanceLine } from '../remittance-contract';
import {
  DIFFERENCE_LABELS,
  REMITTANCE_LABELS,
  REMITTANCE_TONES,
  remittancePath,
} from '../remittance-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;
const DASH = '—';
const orDash = (amount: string, currencyCode: string) =>
  compareAmounts(amount, '0') === 0 ? DASH : formatCash(amount, currencyCode);

/** The files of a month, the newest first. */
export function RemittanceTable({
  files,
  timeZone,
}: {
  files: readonly Remittance[];
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Files from the employer table">
      <Table aria-label="Files from the employer" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Imported</TableCell>
            <TableCell sx={NUMERIC}>Their file says</TableCell>
            <TableCell sx={NUMERIC}>Not paid</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {files.map((file) => {
            const { date, time } = formatInstant(file.uploadedAt, timeZone);
            return (
              <TableRow key={file.id}>
                <TableCell component="th" scope="row">
                  <Link component={NextLink} href={remittancePath(file.cycleId, file.id)}>
                    {`${date} · ${time}`}
                  </Link>
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {file.amount === null ? DASH : formatCash(file.amount, file.currencyCode)}
                </TableCell>
                <TableCell sx={NUMERIC}>{orDash(file.unpaidAmount, file.currencyCode)}</TableCell>
                <TableCell>
                  <StatusChip
                    value={file.status}
                    label={REMITTANCE_LABELS[file.status]}
                    tone={REMITTANCE_TONES[file.status]}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** What was asked against what the file says, one row for each way they compare. */
export function ComparisonTable({
  totals,
  currencyCode,
  hrefOf,
}: {
  totals: readonly DifferenceTotal[];
  currencyCode: string;
  hrefOf: (difference: DifferenceTotal['difference']) => string;
}) {
  const total = (of: 'asked' | 'deducted' | 'unpaid') =>
    formatCash(sumAmounts(totals.map((row) => row[of])), currencyCode);
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Our list against their file table">
      <Table aria-label="Our list against their file" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Result</TableCell>
            <TableCell sx={NUMERIC}>People</TableCell>
            <TableCell sx={NUMERIC}>Asked for</TableCell>
            <TableCell sx={NUMERIC}>Deducted</TableCell>
            <TableCell sx={NUMERIC}>Not paid</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {totals.map(({ difference, people, asked, deducted, unpaid }) => (
            <TableRow key={difference}>
              <TableCell component="th" scope="row">
                <Link component={NextLink} href={hrefOf(difference)}>
                  {DIFFERENCE_LABELS[difference]}
                </Link>
              </TableCell>
              <TableCell sx={NUMERIC}>{people.toLocaleString('en')}</TableCell>
              <TableCell sx={NUMERIC}>{orDash(asked, currencyCode)}</TableCell>
              <TableCell sx={NUMERIC}>{orDash(deducted, currencyCode)}</TableCell>
              <TableCell sx={NUMERIC}>{orDash(unpaid, currencyCode)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell component="th" scope="row">
              Total
            </TableCell>
            <TableCell sx={NUMERIC}>
              {totals.reduce((sum, { people }) => sum + people, 0).toLocaleString('en')}
            </TableCell>
            <TableCell sx={NUMERIC}>{total('asked')}</TableCell>
            <TableCell sx={NUMERIC}>{total('deducted')}</TableCell>
            <TableCell sx={NUMERIC}>{total('unpaid')}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </TableContainer>
  );
}

/** What was deducted from each person. */
export function PeopleTable({
  lines,
  members,
  currencyCode,
  linksReceipts,
}: {
  lines: readonly RemittanceLine[];
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  currencyCode: string;
  linksReceipts: boolean;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="People table">
      <Table aria-label="People" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Line</TableCell>
            <TableCell>Result</TableCell>
            <TableCell sx={NUMERIC}>Asked for</TableCell>
            <TableCell sx={NUMERIC}>Deducted</TableCell>
            <TableCell sx={NUMERIC}>Not paid</TableCell>
            <TableCell>Receipt</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => {
            const member = line.memberId === null ? undefined : members.get(line.memberId);
            const name =
              line.memberId === null
                ? 'Nobody we know'
                : (member?.displayName ?? `Member ${shortId(line.memberId)}`);
            const number =
              line.payrollNumber === null
                ? member?.memberNumber
                : `Payroll number ${line.payrollNumber}`;
            return (
              <TableRow key={line.id}>
                <TableCell component="th" scope="row">
                  {name}
                  {number && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {number}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{line.lineNumber ?? 'Not in the file'}</TableCell>
                <TableCell>{DIFFERENCE_LABELS[line.difference]}</TableCell>
                <TableCell sx={NUMERIC}>{orDash(line.asked, currencyCode)}</TableCell>
                <TableCell sx={NUMERIC}>{orDash(line.deducted, currencyCode)}</TableCell>
                <TableCell sx={NUMERIC}>{orDash(line.unpaid, currencyCode)}</TableCell>
                <TableCell>
                  {line.receiptId === null ? (
                    DASH
                  ) : linksReceipts ? (
                    <Link
                      component={NextLink}
                      href={receiptPath(line.receiptId)}
                      aria-label={`Receipt of ${name}`}
                    >
                      Receipt
                    </Link>
                  ) : (
                    'Credited'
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
