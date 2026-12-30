'use client';

import { useState, useTransition } from 'react';
import { createPortal, flushSync } from 'react-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { formatBusinessDate } from '@/lib/format';
import type { DepositFamily } from '../../families';
import { formatMoney } from '../../products/deposit-product-rules';
import type { DepositStatement } from '../deposit-account-contract';
import { inOut, MOVEMENT_LABELS } from '../deposit-account-rules';
import { readWholeStatement } from '../statement-actions';

/** The statement alone on the paper, whatever else the page shows. */
const PRINT_RULES = `
@media screen { [data-print-statement] { display: none; } }
@media print {
  body > :not([data-print-statement]) { display: none !important; }
  @page { size: A4; margin: 18mm; }
}`;

const PROBLEMS = {
  'too-long': 'These dates have more than 1,000 movements. Choose fewer days and print each part.',
  unavailable: 'The statement couldn’t be read, so nothing was printed. Try again.',
} as const;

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
  const [paper, setPaper] = useState<DepositStatement | null>(null);
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);
  const [reading, startReading] = useTransition();
  const print = () => {
    setProblem(null);
    startReading(async () => {
      const read = await readWholeStatement(family, accountId, from, to).catch(
        () => ({ kind: 'unavailable' }) as const,
      );
      if (read.kind !== 'ready') {
        setProblem(read.kind);
        return;
      }
      // On the page before the browser takes its picture of it.
      flushSync(() => {
        setPaper(read.statement);
      });
      window.print();
    });
  };
  return (
    <Box sx={{ display: 'grid', gap: 2, justifyItems: 'end' }}>
      <Button variant="outlined" onClick={print} loading={reading}>
        Print
      </Button>
      {problem !== null && <Alert severity="warning">{PROBLEMS[problem]}</Alert>}
      {paper !== null &&
        createPortal(
          <div data-print-statement="">
            <style>{PRINT_RULES}</style>
            <StatementPaper heading={heading} statement={paper} />
          </div>,
          document.body,
        )}
    </Box>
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
    <Box
      sx={{
        fontSize: '10pt',
        lineHeight: 1.45,
        color: 'common.black',
        bgcolor: 'common.white',
        '& dl': { display: 'grid', gridTemplateColumns: '35mm 1fr', m: 0, my: '5mm' },
        '& dd': { m: 0 },
        '& table': { width: '100%', borderCollapse: 'collapse' },
        '& th, & td': { p: '1.5mm 2mm', textAlign: 'left', borderBottom: '1px solid' },
        '& .amount': { textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
        '& tr': { breakInside: 'avoid' },
      }}
    >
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
    </Box>
  );
}
