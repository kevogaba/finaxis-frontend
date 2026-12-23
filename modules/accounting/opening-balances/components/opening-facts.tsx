import Typography from '@mui/material/Typography';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import type { OpeningBatch } from '../opening-contract';

interface OpeningFactsProps {
  batch: OpeningBatch;
  people: ReadonlyMap<string, string>;
  timeZone: string;
}

/** The batch's dates and people. A rejection is shown on its own, so a draft lists no decider. */
export function OpeningFacts({ batch, people, timeZone }: OpeningFactsProps) {
  const person = (id: string) => people.get(id) ?? `User ${shortId(id)}`;
  const act = (by: string, at: string | null) => {
    if (at === null) return person(by);
    const { date, time } = formatInstant(at, timeZone);
    return `${person(by)}, ${date} ${time}`;
  };
  const items: DescriptionItem[] = [
    { label: 'Opening date', value: formatBusinessDate(batch.openingDate, 'short') },
    { label: 'Description', value: batch.description ?? '—' },
    { label: 'Functional currency', value: batch.functionalCurrencyCode },
    { label: 'Prepared by', value: person(batch.createdBy) },
  ];
  if (batch.submittedBy !== null) {
    items.push({ label: 'Submitted by', value: act(batch.submittedBy, batch.submittedAt) });
  }
  if (batch.decidedBy !== null) {
    items.push({
      label:
        batch.status === 'DRAFT' || batch.status === 'CANCELLED' ? 'Rejected by' : 'Approved by',
      value: act(batch.decidedBy, batch.decidedAt),
    });
  }
  if (batch.reversedBy !== null) {
    items.push({ label: 'Reversed by', value: act(batch.reversedBy, batch.reversedAt) });
  }
  items.push({
    label: 'Batch ID',
    value: (
      <Typography component="span" variant="body2">
        <CopyIdButton value={batch.id} label="batch ID" />
      </Typography>
    ),
  });
  return <DescriptionList items={items} />;
}
