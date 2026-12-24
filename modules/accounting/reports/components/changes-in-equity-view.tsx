import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import type { ChangesInEquity, EquityFigures, EquityRows } from '../classified-contract';
import { comparativeSpanLabel, spanLabel } from '../report-comparison';
import { FiguresTable } from './figures-table';
import { CoverageNotes, CurrentLinesNote } from './statement-notes';

const MOVEMENTS: readonly { key: Exclude<keyof EquityRows, 'closing'>; label: string }[] = [
  { key: 'opening', label: 'Opening balance' },
  { key: 'surplus', label: 'Surplus for the period' },
  { key: 'yearEndClose', label: 'Year-end close' },
  { key: 'appropriation', label: 'Appropriation of surplus' },
  { key: 'otherMovements', label: 'Other movements' },
];

/**
 * The statement of changes in equity: a column per equity component, one for the earnings not yet
 * closed into equity, and their total. A year earlier, when asked for, is a second table, since each
 * year already uses its columns for the components.
 */
export function ChangesInEquityView({ statement }: { statement: ChangesInEquity }) {
  const { comparative, functionalCurrencyCode: currency } = statement;
  return (
    <PageStack>
      <CoverageNotes years={comparative === null ? [statement] : [statement, comparative]} />
      <EquityTable
        title={
          comparative === null
            ? 'Changes in equity'
            : spanLabel(statement.fromDate, statement.toDate)
        }
        figures={statement}
        currency={currency}
      />
      {comparative !== null && (
        <>
          <EquityTable
            title={comparativeSpanLabel(comparative.fromDate, comparative.toDate)}
            figures={comparative}
            currency={currency}
          />
          <CurrentLinesNote />
        </>
      )}
    </PageStack>
  );
}

function EquityTable({
  title,
  figures,
  currency,
}: {
  title: string;
  figures: EquityFigures;
  currency: string;
}) {
  const columns = [
    ...figures.components.map(({ lineCode, label, rows }) => ({ key: lineCode, label, rows })),
    { key: 'unclosed', label: 'Earnings not yet closed', rows: figures.unclosedEarnings },
    { key: 'total', label: 'Total', rows: figures.total },
  ];
  return (
    <SectionCard title={title}>
      <FiguresTable
        caption={title}
        rowHeading="Movement"
        columns={columns}
        rows={MOVEMENTS.map(({ key, label }) => ({
          key,
          label,
          amounts: columns.map((column) => column.rows[key]),
        }))}
        total={{ label: 'Closing balance', amounts: columns.map((column) => column.rows.closing) }}
        currency={currency}
      />
    </SectionCard>
  );
}
