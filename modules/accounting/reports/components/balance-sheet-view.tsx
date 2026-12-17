import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatAmount, sumAmounts } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import type { BalanceSheet, BalanceSheetSection } from '../report-contract';
import { StatementSectionTable, type StatementSectionLine } from './statement-section-table';

const CURRENT_EARNINGS_LABEL =
  'Current earnings (profit since the first posting; no year-end close yet)';

interface BalanceSheetViewProps {
  sheet: BalanceSheet;
  ledgerHref: (accountId: string) => string;
}

/** A section's lines for its table: a foreign account names its own-currency amount too (R13). */
function sectionLines(
  section: BalanceSheetSection,
  functionalCurrencyCode: string,
): StatementSectionLine[] {
  return section.lines.map((line) => ({
    accountId: line.accountId,
    accountCode: line.accountCode,
    accountName: line.accountName,
    amount: line.amount,
    ...(line.accountCurrencyCode === functionalCurrencyCode
      ? {}
      : {
          ownCurrency: {
            code: line.accountCurrencyCode,
            amount: line.accountCurrencyAmount,
          },
        }),
  }));
}

/**
 * The balance sheet as of a date (R13): Assets, Liabilities and Equity (with current earnings), then
 * the totals and the balance check. Each account links to its ledger from the first of the year.
 */
export function BalanceSheetView({ sheet, ledgerHref }: BalanceSheetViewProps) {
  const currency = sheet.functionalCurrencyCode;
  const sections = [
    {
      title: 'Assets',
      section: sheet.assets,
      totalLabel: 'Total assets',
      emptyText: 'No assets balances.',
      extraRows: [],
    },
    {
      title: 'Liabilities',
      section: sheet.liabilities,
      totalLabel: 'Total liabilities',
      emptyText: 'No liabilities balances.',
      extraRows: [],
    },
    {
      title: 'Equity',
      section: sheet.equity,
      totalLabel: 'Total equity',
      emptyText: 'No equity balances.',
      extraRows: [{ label: CURRENT_EARNINGS_LABEL, amount: sheet.currentEarnings }],
    },
  ];

  const summary: DescriptionItem[] = [
    {
      label: 'Total assets',
      value: formatAmount(sheet.totalAssets, currency),
    },
    {
      label: 'Total liabilities and equity',
      value: formatAmount(sheet.totalLiabilitiesAndEquity, currency),
    },
    {
      label: 'Balance check',
      value: sheet.balanced ? (
        <StatusChip value="BALANCED" label="Balanced" tone="success" />
      ) : (
        <StatusChip value="UNBALANCED" label="Not balanced" tone="error" />
      ),
    },
  ];

  return (
    <Box sx={{ display: 'grid', gap: 3 }}>
      <Typography component="h2" variant="h5">
        As of {formatBusinessDate(sheet.asOfDate, 'long')}
      </Typography>
      {sections.map((entry) => (
        <SectionCard key={entry.title} title={entry.title} headingLevel="h3">
          <StatementSectionTable
            caption={entry.title}
            lines={sectionLines(entry.section, currency)}
            total={
              entry.title === 'Equity'
                ? sumAmounts([entry.section.total, sheet.currentEarnings])
                : entry.section.total
            }
            totalLabel={entry.totalLabel}
            emptyText={entry.emptyText}
            currency={currency}
            extraRows={entry.extraRows}
            ledgerHref={ledgerHref}
          />
        </SectionCard>
      ))}
      <SectionCard title="Summary" headingLevel="h3">
        <DescriptionList items={summary} />
      </SectionCard>
    </Box>
  );
}
