import type { ReactNode } from 'react';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { isoToBusinessDate } from '@/lib/business-date';
import { formatBusinessDate } from '@/lib/format';
import type { AccountOption } from '../account-options';
import type { ManualJournalLine } from '../journal-contract';
import type { JournalFormValues } from '../journal-form-schema';
import { JournalLinesTable } from './journal-lines-table';

const NOT_SET = (
  <Typography component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>
    Not set
  </Typography>
);

interface JournalReviewStepProps {
  values: JournalFormValues;
  options: readonly AccountOption[];
  functionalCurrency: string | null;
  /** The branch the journal is recorded for (create); omitted on an edit. */
  branchLabel?: string;
  /** A save in flight: Edit would move the wizard under it. */
  pending: boolean;
  /** The step to go back to: 0 header, 1 lines. */
  onEdit: (step: number) => void;
}

const dateOrNotSet = (iso: string): ReactNode => {
  const wire = isoToBusinessDate(iso);
  return wire === null ? NOT_SET : formatBusinessDate(wire, 'short');
};

/** The review step: the header and the lines as they will be saved, each with a way back (R11). */
export function JournalReviewStep({
  values,
  options,
  functionalCurrency,
  branchLabel,
  pending,
  onEdit,
}: JournalReviewStepProps) {
  const accounts = Object.fromEntries(
    options.map((option) => [option.id, { code: option.code, name: option.name }]),
  );
  // The form's lines as the lines table reads them (wire-shaped; blanks are null, as on the record).
  const lines: ManualJournalLine[] = values.lines.map((line, index) => ({
    lineNumber: index + 1,
    accountId: line.accountId,
    side: line.side,
    amount: line.amount,
    currencyCode: line.currencyCode,
    narrative: line.narrative === undefined || line.narrative === '' ? null : line.narrative,
    functionalPerUnitRate: line.rate === '' ? null : line.rate,
    functionalAmount: line.functionalAmount === '' ? null : line.functionalAmount,
    settlesAtCarrying: line.settlesAtCarrying ?? false,
  }));

  const header: { label: string; value: ReactNode }[] = [
    { label: 'Title', value: values.title },
    { label: 'Reason', value: values.narrative },
    { label: 'External reference', value: values.externalReference || NOT_SET },
    { label: 'Transaction date', value: dateOrNotSet(values.transactionDate) },
    { label: 'Value date', value: dateOrNotSet(values.valueDate) },
    { label: 'Posting date', value: dateOrNotSet(values.postingDate) },
  ];
  if (branchLabel !== undefined) header.unshift({ label: 'Branch', value: branchLabel });

  return (
    <>
      <SectionCard
        title="Header"
        headingLevel="h3"
        actions={
          <Button
            size="small"
            aria-label="Edit header"
            disabled={pending}
            onClick={() => {
              onEdit(0);
            }}
          >
            Edit
          </Button>
        }
      >
        <DescriptionList columns={1} items={header} />
      </SectionCard>
      <SectionCard
        title="Lines"
        headingLevel="h3"
        actions={
          <Button
            size="small"
            aria-label="Edit lines"
            disabled={pending}
            onClick={() => {
              onEdit(1);
            }}
          >
            Edit
          </Button>
        }
      >
        <JournalLinesTable
          lines={lines}
          accounts={accounts}
          functionalCurrency={functionalCurrency}
        />
      </SectionCard>
    </>
  );
}
