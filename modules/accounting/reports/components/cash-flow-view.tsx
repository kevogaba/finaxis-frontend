import Typography from '@mui/material/Typography';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { formatAmount, signedSide } from '@/lib/accounting/money';
import type { CashFlow, CashFlowFigures } from '../classified-contract';
import { comparativeSpanLabel, spanLabel } from '../report-comparison';
import { FiguresTable, type FiguresRow } from './figures-table';
import { CoverageNotes, CurrentLinesNote } from './statement-notes';

const SECTIONS = [
  { key: 'operating', title: 'Operating activities', total: 'Net cash from operating activities' },
  { key: 'investing', title: 'Investing activities', total: 'Net cash from investing activities' },
  { key: 'financing', title: 'Financing activities', total: 'Net cash from financing activities' },
] as const;

/** Why the surplus differs from the income statement's net income in a year the books opened. */
function openedEarningsText(year: CashFlowFigures, currency: string, dated: boolean): string {
  const start = dated ? `For ${spanLabel(year.fromDate, year.toDate)}, the` : 'The';
  return `${start} surplus leaves out ${formatAmount(year.openedEarnings, currency)} of earnings that came in with the opening balances. The income statement's net income of ${formatAmount(year.netIncome, currency)} includes them.`;
}

/**
 * The cash flow statement: the surplus turned into cash from operating activities, then investing and
 * financing, then the change from the cash at the start to the cash at the end. A year earlier, when
 * asked for, is a second column. A line belongs to the pack, not to an account, so it has no link.
 */
export function CashFlowView({ statement }: { statement: CashFlow }) {
  const { comparative, functionalCurrencyCode: currency } = statement;
  const years: CashFlowFigures[] = comparative === null ? [statement] : [statement, comparative];
  const columns =
    comparative === null
      ? [{ key: 'current', label: 'Amount' }]
      : [
          { key: 'current', label: spanLabel(statement.fromDate, statement.toDate) },
          {
            key: 'earlier',
            label: comparativeSpanLabel(comparative.fromDate, comparative.toDate),
          },
        ];
  const row = (
    key: string,
    label: string,
    pick: (figures: CashFlowFigures) => string,
    strong = false,
  ): FiguresRow => ({ key, label, amounts: years.map(pick), strong });

  const surplus = [
    row('surplus', 'Net surplus', (year) => year.netSurplus),
    row(
      'unrealised',
      'Unrealised exchange differences',
      (year) => year.unrealisedExchangeDifferences,
    ),
  ];

  return (
    <PageStack>
      <CoverageNotes years={years} />
      {SECTIONS.map(({ key, title, total }) => (
        <SectionCard key={key} title={title}>
          <FiguresTable
            caption={title}
            rowHeading="Line"
            columns={columns}
            rows={[
              ...(key === 'operating' ? surplus : []),
              ...statement[key].lines.map((line) =>
                row(
                  line.lineCode,
                  line.label,
                  (year) =>
                    year[key].lines.find((other) => other.lineCode === line.lineCode)?.amount ??
                    '0',
                ),
              ),
            ]}
            total={row(key, total, (year) => year[key].total)}
            emptyText={`There are no lines for ${title.toLowerCase()}.`}
            currency={currency}
          />
          {key === 'operating' &&
            years
              .filter((year) => signedSide(year.openedEarnings) !== null)
              .map((year) => (
                <Typography
                  key={year.fromDate}
                  variant="body2"
                  sx={{ color: 'text.secondary', px: 4.5, py: 3 }}
                >
                  {openedEarningsText(year, currency, comparative !== null)}
                </Typography>
              ))}
        </SectionCard>
      ))}
      <SectionCard title="Change in cash">
        <FiguresTable
          caption="Change in cash"
          rowHeading="Line"
          columns={columns}
          rows={[
            ...SECTIONS.map(({ key, total }) => row(key, total, (year) => year[key].total)),
            row(
              'exchange',
              'Exchange differences on cash held',
              (year) => year.exchangeEffectOnCash,
            ),
            row('change', 'Net change in cash', (year) => year.netChangeInCash, true),
            row('opening', 'Cash at the start', (year) => year.openingCash),
          ]}
          total={row('closing', 'Cash at the end', (year) => year.closingCash)}
          currency={currency}
        />
      </SectionCard>
      {comparative !== null && <CurrentLinesNote />}
    </PageStack>
  );
}
