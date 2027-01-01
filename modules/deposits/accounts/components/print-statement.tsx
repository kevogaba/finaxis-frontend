'use client';

import Box from '@mui/material/Box';
import { PrintStatementSheet } from '@/components/data-display/print-sheet';
import { formatBusinessDate } from '@/lib/format';
import type { DepositFamily } from '../../families';
import { formatMoney } from '../../products/deposit-product-rules';
import type { DepositStatement } from '../deposit-account-contract';
import { inOut, MOVEMENT_LABELS } from '../deposit-account-rules';
import { readWholeStatement } from '../statement-actions';

export interface StatementHeading {
  organisationName: string;
  branchName: string;
  accountNumber: string;
  productName: string;
  /** `null` where the reader can't open the member. The paper never carries their name. */
  memberNumber: string | null;
}

interface PrintStatementProps {
  family: DepositFamily;
  accountId: string;
  /** ISO dates, both included. */
  from: string;
  to: string;
  heading: StatementHeading;
}

/** Prints every movement between the dates, not only the page on the screen. */
export function PrintStatement({ family, accountId, from, to, heading }: PrintStatementProps) {
  return (
    <PrintStatementSheet read={() => readWholeStatement(family, accountId, from, to)}>
      {(statement) => <StatementPaper heading={heading} statement={statement} />}
    </PrintStatementSheet>
  );
}

/** What a member takes home. It names their number and never their name, in case it is left behind. */
export function StatementPaper({
  heading,
  statement,
}: {
  heading: StatementHeading;
  statement: DepositStatement;
}) {
  const { currencyCode } = statement;
  const money = (amount: string) => formatMoney(amount, currencyCode);
  const facts: (readonly [string, string])[] = [
    ['Account', heading.accountNumber],
    ['Product', heading.productName],
    ...(heading.memberNumber === null ? [] : [['Member number', heading.memberNumber] as const]),
    ['Branch', heading.branchName],
    [
      'Dates',
      `${formatBusinessDate(statement.from, 'long')} to ${formatBusinessDate(statement.to, 'long')}`,
    ],
  ];
  return (
    <>
      <Box sx={{ fontWeight: 700, fontSize: '1.4em' }}>{heading.organisationName}</Box>
      <Box>Statement of account</Box>
      <dl>
        {facts.map(([label, value]) => (
          <Box key={label} sx={{ display: 'contents' }}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </Box>
        ))}
      </dl>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>What happened</th>
            <th className="amount">In</th>
            <th className="amount">Out</th>
            <th className="amount">Balance</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={4}>Balance at the start</td>
            <td className="amount">{money(statement.openingBalance)}</td>
          </tr>
          {statement.lines.map((line) => {
            const amount = inOut(line.amount, currencyCode);
            return (
              <tr key={line.movementId}>
                <td>{formatBusinessDate(line.valueDate, 'short')}</td>
                <td>{MOVEMENT_LABELS[line.type]}</td>
                <td className="amount">{amount.in}</td>
                <td className="amount">{amount.out}</td>
                <td className="amount">{money(line.balance)}</td>
              </tr>
            );
          })}
          <tr>
            <th colSpan={4}>Balance at the end</th>
            <th className="amount">{money(statement.closingBalance)}</th>
          </tr>
        </tbody>
      </table>
    </>
  );
}
