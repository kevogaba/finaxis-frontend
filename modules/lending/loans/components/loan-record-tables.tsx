import type { ReactNode } from 'react';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import { monthOf } from '@/modules/payments/check-off/cycle-rules';
import { formatMoney } from '../../products/loan-product-rules';
import type {
  Loan,
  LoanChange,
  LoanDeduction,
  LoanInstalment,
  LoanMovement,
  LoanPayout,
} from '../loan-contract';
import {
  CHANNEL_LABELS,
  daysLateText,
  DEDUCTION_LABELS,
  instalmentChip,
  KIND_LABELS,
  MOVEMENT_LABELS,
  movementCells,
  paymentsDuePath,
  SOURCE_LABELS,
} from '../loan-rules';
import { NUMERIC, Under } from './loan-table';

const day = (date: string) => formatBusinessDate(date, 'short');

/** The frame of a loan's small tables: a header row, the first cell of each row its name. */
export function Rows({
  label,
  minWidth,
  head,
  rows,
}: {
  label: string;
  minWidth: number;
  head: readonly { label: string; amount?: boolean }[];
  rows: readonly { id: string; cells: readonly ReactNode[] }[];
}) {
  const align = (index: number) => (head[index]?.amount ? NUMERIC : undefined);
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth }}>
        <TableHead>
          <TableRow>
            {head.map((column, index) => (
              <TableCell key={column.label} sx={align(index)}>
                {column.label}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ id, cells }) => (
            <TableRow key={id}>
              {cells.map((cell, index) => (
                <TableCell
                  key={head[index]?.label}
                  {...(index === 0 ? { component: 'th', scope: 'row' } : {})}
                  sx={align(index)}
                >
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** One page of a plan of payments. Only the plan in use says what was paid. */
export function InstalmentTable({
  loan,
  lines,
  inUse,
}: {
  loan: Loan;
  lines: readonly LoanInstalment[];
  inUse: boolean;
}) {
  const money = (amount: string) => formatMoney(amount, loan.currencyCode);
  return (
    <Rows
      label="Payments due"
      minWidth={760}
      head={[
        { label: 'No.' },
        { label: 'Due' },
        { label: 'Loan', amount: true },
        { label: 'Interest', amount: true },
        { label: 'Charges', amount: true },
        { label: 'To pay', amount: true },
        ...(inUse ? [{ label: 'Status' }] : []),
      ]}
      rows={lines.map((line) => {
        const chip = instalmentChip(line, loan);
        return {
          id: String(line.number),
          cells: [
            line.number,
            day(line.dueOn),
            money(line.principal),
            money(line.interest),
            money(line.fees),
            money(line.total),
            ...(inUse ? [chip && <StatusChip key="status" value="" {...chip} />] : []),
          ],
        };
      })}
    />
  );
}

/** One page of what happened to a loan. */
export function LoanMovementTable({
  movements,
  currencyCode,
}: {
  movements: readonly LoanMovement[];
  currencyCode: string;
}) {
  return (
    <Rows
      label="History"
      minWidth={820}
      head={[
        { label: 'Date' },
        { label: 'What happened' },
        { label: 'Loan', amount: true },
        { label: 'Interest', amount: true },
        { label: 'Fees and penalties', amount: true },
        { label: 'Paid from' },
      ]}
      rows={movements.map((movement) => {
        const cells = movementCells(movement, currencyCode);
        const undid = movements.find(({ id }) => id === movement.reversesId);
        return {
          id: movement.id,
          cells: [
            day(movement.valueDate),
            <span key="what">
              {MOVEMENT_LABELS[movement.type]}
              {undid && (
                <Under>{`${MOVEMENT_LABELS[undid.type]} of ${day(undid.valueDate)}`}</Under>
              )}
            </span>,
            cells.loan,
            cells.interest,
            cells.other,
            movement.paidFrom === null ? '' : SOURCE_LABELS[movement.paidFrom],
          ],
        };
      })}
    />
  );
}

/** One page of a loan's payouts. `payoutHref` is `null` for who may not open them. */
export function LoanPayoutTable({
  payouts,
  currencyCode,
  payoutHref,
}: {
  payouts: readonly LoanPayout[];
  currencyCode: string;
  payoutHref: ((payoutId: string) => string) | null;
}) {
  const money = (amount: string) => formatMoney(amount, currencyCode);
  return (
    <Rows
      label="Payouts"
      minWidth={900}
      head={[
        { label: 'Part' },
        { label: 'Amount', amount: true },
        { label: 'Kept back', amount: true },
        { label: 'Cleared the earlier loan', amount: true },
        { label: 'Member got', amount: true },
        { label: 'To' },
        { label: 'Status' },
      ]}
      rows={payouts.map((payout) => {
        const to = payout.channel === null ? '—' : CHANNEL_LABELS[payout.channel];
        return {
          id: payout.id,
          cells: [
            payout.part,
            money(payout.amount),
            money(payout.keptBack),
            money(payout.cleared),
            money(payout.received),
            payout.payoutId !== null && payoutHref !== null ? (
              <Link key="to" component={NextLink} href={payoutHref(payout.payoutId)}>
                {to}
              </Link>
            ) : (
              to
            ),
            <span key="status">
              <StatusChip
                value=""
                label={payout.cameBack ? 'Came back' : 'Paid'}
                tone={payout.cameBack ? 'error' : 'success'}
              />
              {payout.returnedOn !== null && <Under>{day(payout.returnedOn)}</Under>}
            </span>,
          ],
        };
      })}
    />
  );
}

/** One page of the plans a decision replaced. */
export function LoanChangeTable({
  loanId,
  changes,
  people,
}: {
  loanId: string;
  changes: readonly LoanChange[];
  people: ReadonlyMap<string, string>;
}) {
  return (
    <Rows
      label="Changes"
      minWidth={760}
      head={[
        { label: 'Date' },
        { label: 'What changed' },
        { label: 'How late it was' },
        { label: 'Plan before' },
        { label: 'Put in place by' },
      ]}
      rows={changes.map((change) => ({
        id: change.id,
        cells: [
          day(change.appliedOn),
          <span key="what">
            {KIND_LABELS[change.kind]}
            {change.addedOverdue && <Under>What was overdue became part of the loan</Under>}
          </span>,
          change.daysLateBefore === 0
            ? 'Not late'
            : daysLateText({ daysLate: change.daysLateBefore }),
          <Link
            key="plan"
            component={NextLink}
            href={`${paymentsDuePath(loanId)}?plan=${change.fromPlan}`}
          >
            {`Plan ${change.fromPlan}`}
          </Link>,
          people.get(change.appliedBy) ?? 'Someone else',
        ],
      }))}
    />
  );
}

/** The latest months in which an employer paid something else than asked. */
export function LoanDeductionTable({ deductions }: { deductions: readonly LoanDeduction[] }) {
  return (
    <Rows
      label="Deductions that differ"
      minWidth={640}
      head={[
        { label: 'Month' },
        { label: 'Asked', amount: true },
        { label: 'Received', amount: true },
        { label: 'Difference' },
      ]}
      rows={deductions.map((deduction) => ({
        id: `${deduction.period} ${deduction.employerId}`,
        cells: [
          monthOf(deduction.period),
          formatMoney(deduction.expected, deduction.currencyCode),
          formatMoney(deduction.credited, deduction.currencyCode),
          DEDUCTION_LABELS[deduction.kind],
        ],
      }))}
    />
  );
}
