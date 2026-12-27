import Alert from '@mui/material/Alert';
import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { absoluteAmount, formatAmount, signedSide } from '@/lib/accounting/money';
import type { IncomeStatement, IncomeStatementSection } from '../report-contract';
import { comparativeSpanLabel, joinComparativeLines, spanLabel } from '../report-comparison';
import { CoverageNotes } from './statement-notes';
import { StatementSectionTable, type StatementSectionLine } from './statement-section-table';

interface IncomeStatementViewProps {
  statement: IncomeStatement;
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
 * A loss reads "Net loss" with the magnitude. The statement a year earlier, when asked for, is a
 * second column. Each account links to its ledger for the same window.
 */
export function IncomeStatementView({ statement, ledgerHref }: IncomeStatementViewProps) {
  const { comparative, functionalCurrencyCode: currency } = statement;
  const amountLabel = spanLabel(statement.fromDate, statement.toDate);
  const comparativeLabel =
    comparative === null ? '' : comparativeSpanLabel(comparative.fromDate, comparative.toDate);
  const nothingEarlier =
    comparative?.income.lines.length === 0 && comparative.expenses.lines.length === 0;
  const net = (amount: string, suffix: string) => ({
    label: `${signedSide(amount) === 'CREDIT' ? 'Net loss' : 'Net income'}${suffix}`,
    value: formatAmount(absoluteAmount(amount), currency),
  });
  const linesOf = (section: 'income' | 'expenses') =>
    comparative === null
      ? sectionLines(statement[section])
      : joinComparativeLines(sectionLines(statement[section]), sectionLines(comparative[section]));
  const comparisonOf = (section: 'income' | 'expenses') =>
    comparative === null
      ? undefined
      : { amountLabel, comparativeLabel, total: comparative[section].total };

  return (
    <PageStack>
      <CoverageNotes years={comparative === null ? [statement] : [statement, comparative]} />
      {nothingEarlier && statement.booksOpenedOn === null && (
        <Alert severity="info" role="note">
          There are no figures for {comparativeLabel}. Your books may not have been open then.
        </Alert>
      )}
      <SectionCard title="Income">
        <StatementSectionTable
          caption="Income"
          lines={linesOf('income')}
          comparison={comparisonOf('income')}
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
          lines={linesOf('expenses')}
          comparison={comparisonOf('expenses')}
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
          items={[
            net(statement.netIncome, ''),
            ...(comparative === null ? [] : [net(comparative.netIncome, `, ${comparativeLabel}`)]),
          ]}
        />
      </SectionCard>
    </PageStack>
  );
}
