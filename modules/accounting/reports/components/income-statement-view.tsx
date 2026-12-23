import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { absoluteAmount, formatAmount, formatDecimal, signedSide } from '@/lib/accounting/money';
import type { IncomeStatement, IncomeStatementSection } from '../report-contract';
import { StatementSectionTable, type StatementSectionLine } from './statement-section-table';

const CURRENCY_NOTE = "Amounts are in the organisation's functional currency.";

interface IncomeStatementViewProps {
  statement: IncomeStatement;
  /** The functional currency, or `null` when it is unknown (the statement carries none). */
  currency: string | null;
  ledgerHref: (accountId: string) => string;
}

function sectionLines(section: IncomeStatementSection): StatementSectionLine[] {
  return section.lines.map((line) => ({
    accountId: line.accountId,
    accountCode: line.accountCode,
    accountName: line.accountName,
    amount: line.amount,
  }));
}

/**
 * The income statement over a period or window (R14): income, then expenses, then the net result.
 * A loss reads "Net loss" with the magnitude. Each account links to its ledger for the same window.
 */
export function IncomeStatementView({ statement, currency, ledgerHref }: IncomeStatementViewProps) {
  const loss = signedSide(statement.netIncome) === 'CREDIT';
  const magnitude = absoluteAmount(statement.netIncome);
  const netText = currency === null ? formatDecimal(magnitude) : formatAmount(magnitude, currency);

  return (
    <PageStack>
      <SectionCard title="Income">
        <StatementSectionTable
          caption="Income"
          lines={sectionLines(statement.income)}
          total={statement.income.total}
          totalLabel="Total income"
          emptyText="No income in this window."
          currency={currency}
          ledgerHref={ledgerHref}
        />
      </SectionCard>
      <SectionCard title="Expenses">
        <StatementSectionTable
          caption="Expenses"
          lines={sectionLines(statement.expenses)}
          total={statement.expenses.total}
          totalLabel="Total expenses"
          emptyText="No expenses in this window."
          currency={currency}
          ledgerHref={ledgerHref}
        />
      </SectionCard>
      <SectionCard title="Result">
        <DescriptionList
          columns={1}
          items={[{ label: loss ? 'Net loss' : 'Net income', value: netText }]}
        />
        {currency === null && (
          <Typography
            variant="caption"
            component="p"
            sx={{ color: 'text.secondary', px: 4.5, pb: 3 }}
          >
            {CURRENCY_NOTE}
          </Typography>
        )}
      </SectionCard>
    </PageStack>
  );
}
