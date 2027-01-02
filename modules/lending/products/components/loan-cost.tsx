import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { PrintSheet } from '@/components/data-display/print-sheet';
import { SectionCard } from '@/components/data-display/section-card';
import type { RuleItem } from '@/lib/rule-changes';
import type { Frequency, LoanQuote } from '../loan-product-contract';
import {
  chargeRows,
  NO_PROMISE,
  PAYMENT_COLUMNS,
  paymentRows,
  quoteFigures,
} from '../loan-quote-rules';

interface LoanCostProps {
  quote: LoanQuote;
  frequency: Frequency;
  organisationName: string;
  productName: string;
  /** What was asked, in words. */
  question: string;
}

/** What the loan would cost, and when it is paid back. */
export function LoanCost(props: LoanCostProps) {
  const { quote, frequency, question } = props;
  const charges = chargeRows(quote);
  return (
    <>
      <SectionCard
        title="What it would cost"
        description={question}
        actions={
          <PrintSheet>
            <LoanCostPaper {...props} />
          </PrintSheet>
        }
      >
        <DescriptionList items={quoteFigures(quote, frequency)} />
      </SectionCard>
      <SectionCard title="Charges">
        {charges.length === 0 ? (
          <EmptyState title="No charges" description="This product takes no fee or insurance." />
        ) : (
          <TableContainer tabIndex={0} role="region" aria-label="Charges table">
            <Table aria-label="Charges" sx={{ minWidth: 480 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Charge</TableCell>
                  <TableCell>Paid</TableCell>
                  <TableCell align="right">Amount</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {charges.map(({ code, name, paid, amount }) => (
                  <TableRow key={code}>
                    <TableCell component="th" scope="row">
                      {name}
                    </TableCell>
                    <TableCell>{paid}</TableCell>
                    <TableCell align="right">{amount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </SectionCard>
      <QuotePayments quote={quote} />
    </>
  );
}

/** When a loan is paid back, line by line. */
export function QuotePayments({ quote, description }: { quote: LoanQuote; description?: string }) {
  return (
    <SectionCard title="Payments" description={description}>
      <TableContainer
        tabIndex={0}
        role="region"
        aria-label="Payments table"
        sx={{ maxHeight: { md: 'calc(100dvh - 300px)' } }}
      >
        <Table stickyHeader size="small" aria-label="Payments" sx={{ minWidth: 820 }}>
          <TableHead>
            <TableRow>
              <TableCell>Number</TableCell>
              <TableCell>Due on</TableCell>
              {PAYMENT_COLUMNS.map((column) => (
                <TableCell key={column} align="right">
                  {column}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {paymentRows(quote).map(({ number, dueOn, amounts }) => (
              <TableRow key={number}>
                <TableCell>{number}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{dueOn}</TableCell>
                {amounts.map((amount, index) => (
                  <TableCell
                    key={PAYMENT_COLUMNS[index]}
                    align="right"
                    sx={{ whiteSpace: 'nowrap' }}
                  >
                    {amount}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </SectionCard>
  );
}

/** Facts on paper, a line each. */
export function PaperFacts({ items }: { items: readonly RuleItem[] }) {
  return (
    <dl>
      {items.map(({ label, value }) => (
        <Box key={label} sx={{ display: 'contents' }}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </Box>
      ))}
    </dl>
  );
}

/** The same payments on paper. */
export function PaperPayments({ quote }: { quote: LoanQuote }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Number</th>
          <th>Due on</th>
          {PAYMENT_COLUMNS.map((column) => (
            <th key={column} className="amount">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {paymentRows(quote).map(({ number, dueOn, amounts }) => (
          <tr key={number}>
            <td>{number}</td>
            <td>{dueOn}</td>
            {amounts.map((amount, index) => (
              <td key={PAYMENT_COLUMNS[index]} className="amount">
                {amount}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What a member may take home. It names nobody. */
export function LoanCostPaper({
  quote,
  frequency,
  organisationName,
  productName,
  question,
}: LoanCostProps) {
  return (
    <>
      <Box sx={{ fontWeight: 700, fontSize: '1.4em' }}>{organisationName}</Box>
      <Box>
        What a loan would cost: {productName}. {question}
      </Box>
      <PaperFacts
        items={[
          ...quoteFigures(quote, frequency),
          ...chargeRows(quote).map(({ name, paid, amount }) => ({
            label: name,
            value: `${amount}. ${paid}`,
          })),
        ]}
      />
      <PaperPayments quote={quote} />
      <Box>{NO_PROMISE}</Box>
    </>
  );
}
