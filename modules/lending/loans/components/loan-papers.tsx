'use client';

import Box from '@mui/material/Box';
import { PrintSheet, PrintStatementSheet } from '@/components/data-display/print-sheet';
import { formatBusinessDate } from '@/lib/format';
import { formatMoney } from '../../products/loan-product-rules';
import type { LoanClearance, LoanStatement } from '../loan-contract';
import { addedRepaid, clearanceRows, MOVEMENT_LABELS, roundedMoney } from '../loan-rules';
import { readWholeLoanStatement } from '../statement-actions';

export interface LoanPaperHeading {
  organisationName: string;
  branchName: string;
  loanNumber: string;
  productName: string;
  /** `null` where the reader can't open the member. The paper never carries their name. */
  memberNumber: string | null;
}

/** What is owed beside the loan itself, today, for the foot of a statement. */
export type OwedBeside = readonly { label: string; value: string }[];

function Facts({ heading, more }: { heading: LoanPaperHeading; more: [string, string] }) {
  const facts: (readonly [string, string])[] = [
    ['Loan', heading.loanNumber],
    ['Product', heading.productName],
    ...(heading.memberNumber === null ? [] : [['Member number', heading.memberNumber] as const]),
    ['Branch', heading.branchName],
    more,
  ];
  return (
    <dl>
      {facts.map(([label, value]) => (
        <Box key={label} sx={{ display: 'contents' }}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </Box>
      ))}
    </dl>
  );
}

/** What a member takes home. It names their number and never their name. */
export function LoanStatementPaper({
  heading,
  statement,
  beside,
}: {
  heading: LoanPaperHeading;
  statement: LoanStatement;
  beside: OwedBeside;
}) {
  const { currencyCode } = statement;
  const money = (amount: string) => formatMoney(amount, currencyCode);
  const day = (date: string) => formatBusinessDate(date, 'long');
  return (
    <>
      <Box sx={{ fontWeight: 700, fontSize: '1.4em' }}>{heading.organisationName}</Box>
      <Box>Loan statement</Box>
      <Facts heading={heading} more={['Dates', `${day(statement.from)} to ${day(statement.to)}`]} />
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>What happened</th>
            <th className="amount">Added</th>
            <th className="amount">Repaid</th>
            <th className="amount">Still owed</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={4}>Owed at the start</td>
            <td className="amount">{money(statement.openingBalance)}</td>
          </tr>
          {statement.lines.map((line) => {
            const { added, repaid } = addedRepaid(line.amount, currencyCode);
            return (
              <tr key={line.movementId}>
                <td>{formatBusinessDate(line.valueDate, 'short')}</td>
                <td>{MOVEMENT_LABELS[line.type]}</td>
                <td className="amount">{added}</td>
                <td className="amount">{repaid}</td>
                <td className="amount">{money(line.balance)}</td>
              </tr>
            );
          })}
          <tr>
            <th colSpan={4}>Owed at the end</th>
            <th className="amount">{money(statement.closingBalance)}</th>
          </tr>
        </tbody>
      </table>
      <Box>Interest, fees and penalties are not in the table. Owed today:</Box>
      <dl>
        {beside.map(({ label, value }) => (
          <Box key={label} sx={{ display: 'contents' }}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </Box>
        ))}
      </dl>
    </>
  );
}

interface PrintLoanStatementProps {
  loanId: string;
  /** ISO dates, both included. */
  from: string;
  to: string;
  heading: LoanPaperHeading;
  beside: OwedBeside;
}

/** Prints everything between the dates, not only the page on the screen. */
export function PrintLoanStatement({ loanId, from, to, heading, beside }: PrintLoanStatementProps) {
  return (
    <PrintStatementSheet read={() => readWholeLoanStatement(loanId, from, to)}>
      {(statement) => (
        <LoanStatementPaper heading={heading} statement={statement} beside={beside} />
      )}
    </PrintStatementSheet>
  );
}

/** Prints what closes the loan today. */
export function PrintClearance({
  heading,
  clearance,
}: {
  heading: LoanPaperHeading;
  clearance: LoanClearance;
}) {
  const money = (amount: string) => roundedMoney(amount, clearance.currencyCode);
  return (
    <PrintSheet>
      <Box sx={{ fontWeight: 700, fontSize: '1.4em' }}>{heading.organisationName}</Box>
      <Box>What would clear the loan</Box>
      <Facts
        heading={heading}
        more={['Good for payment on', formatBusinessDate(clearance.on, 'long')]}
      />
      <table>
        <tbody>
          {clearanceRows(clearance).map(({ label, amount }) => (
            <tr key={label}>
              <td>{label}</td>
              <td className="amount">{money(amount)}</td>
            </tr>
          ))}
          <tr>
            <th>In all</th>
            <th className="amount">{money(clearance.total)}</th>
          </tr>
        </tbody>
      </table>
    </PrintSheet>
  );
}
