import Alert from '@mui/material/Alert';
import Typography from '@mui/material/Typography';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatAmount, signedSide, sumAmounts } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import type { BalanceSheet, BalanceSheetSection } from '../report-contract';
import { joinComparativeLines } from '../report-comparison';
import { StatementSectionTable, type StatementSectionLine } from './statement-section-table';

const CURRENT_EARNINGS_LABEL = 'Current earnings (profit not yet closed to retained earnings)';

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

/** Why a date has no figures, where the opening of the books explains it: a branch may have had
 * nothing yet, long after they opened. */
function whyNothing({ booksOpenedOn }: BalanceSheet, asOfDate: string): string | null {
  if (booksOpenedOn === null) return 'Your books may not have been open then.';
  return fromWireDate(asOfDate) < fromWireDate(booksOpenedOn)
    ? `Your books opened on ${formatBusinessDate(booksOpenedOn, 'short')}.`
    : null;
}

/**
 * The balance sheet as of a date (R13): Assets, Liabilities and Equity (with current earnings), then
 * the totals and the balance check, beside the sheet a year earlier when it was asked for. Each account links to its ledger from the first of the year.
 */
export function BalanceSheetView({ sheet, ledgerHref }: BalanceSheetViewProps) {
  const currency = sheet.functionalCurrencyCode;
  const { comparative } = sheet;
  const asOf = formatBusinessDate(sheet.asOfDate, 'short');
  const earlier = comparative === null ? null : formatBusinessDate(comparative.asOfDate, 'short');
  const nothingEarlier =
    comparative !== null &&
    signedSide(comparative.currentEarnings) === null &&
    [comparative.assets, comparative.liabilities, comparative.equity].every(
      (section) => section.lines.length === 0,
    );
  const sections = [
    {
      title: 'Assets',
      section: sheet.assets,
      earlier: comparative?.assets,
      totalLabel: 'Total assets',
      emptyText: 'No assets balances.',
      extraRows: [],
    },
    {
      title: 'Liabilities',
      section: sheet.liabilities,
      earlier: comparative?.liabilities,
      totalLabel: 'Total liabilities',
      emptyText: 'No liabilities balances.',
      extraRows: [],
    },
    {
      title: 'Equity',
      section: sheet.equity,
      earlier: comparative?.equity,
      totalLabel: 'Total equity',
      emptyText: 'No equity balances.',
      extraRows: [
        {
          label: CURRENT_EARNINGS_LABEL,
          amount: sheet.currentEarnings,
          comparativeAmount: comparative?.currentEarnings,
        },
      ],
    },
  ];

  const balanced = sheet.balanced && (comparative === null || comparative.balanced);
  const totalOf = (title: string, total: string, currentEarnings: string) =>
    title === 'Equity' ? sumAmounts([total, currentEarnings]) : total;

  const summary: DescriptionItem[] = [
    {
      label: 'Total assets',
      value: formatAmount(sheet.totalAssets, currency),
    },
    {
      label: 'Total liabilities and equity',
      value: formatAmount(sheet.totalLiabilitiesAndEquity, currency),
    },
    ...(comparative === null
      ? []
      : [
          {
            label: `Total assets, ${earlier}`,
            value: formatAmount(comparative.totalAssets, currency),
          },
          {
            label: `Total liabilities and equity, ${earlier}`,
            value: formatAmount(comparative.totalLiabilitiesAndEquity, currency),
          },
        ]),
    {
      label: 'Balance check',
      value: balanced ? (
        <StatusChip value="BALANCED" label="Balanced" tone="success" />
      ) : (
        <StatusChip value="UNBALANCED" label="Not balanced" tone="error" />
      ),
    },
  ];

  return (
    <PageStack>
      <Typography component="h2" variant="h5">
        As of {asOf}
      </Typography>
      {nothingEarlier && (
        <Alert severity="info" role="note">
          There are no figures as of {earlier}. {whyNothing(sheet, comparative.asOfDate)}
        </Alert>
      )}
      {sections.map((entry) => (
        <SectionCard key={entry.title} title={entry.title} headingLevel="h3">
          <StatementSectionTable
            caption={entry.title}
            lines={
              entry.earlier === undefined
                ? sectionLines(entry.section, currency)
                : joinComparativeLines(
                    sectionLines(entry.section, currency),
                    sectionLines(entry.earlier, currency),
                  )
            }
            total={totalOf(entry.title, entry.section.total, sheet.currentEarnings)}
            totalLabel={entry.totalLabel}
            emptyText={entry.emptyText}
            currency={currency}
            extraRows={entry.extraRows}
            comparison={
              comparative === null || entry.earlier === undefined || earlier === null
                ? undefined
                : {
                    amountLabel: asOf,
                    comparativeLabel: earlier,
                    total: totalOf(entry.title, entry.earlier.total, comparative.currentEarnings),
                  }
            }
            ledgerHref={ledgerHref}
          />
        </SectionCard>
      ))}
      <SectionCard title="Summary" headingLevel="h3">
        <DescriptionList items={summary} />
      </SectionCard>
    </PageStack>
  );
}
