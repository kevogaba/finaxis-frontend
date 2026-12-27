import Typography from '@mui/material/Typography';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { formatAmount, trimTrailingZeros } from '@/lib/accounting/money';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { labelFor, SURPLUS_SOURCES } from '../../reference-data';
import type { Appropriation } from '../appropriation-contract';

/** A rejection makes it a draft again, and the platform keeps who rejected it until an approval. */
const DECIDER_LABELS: Readonly<Record<string, string | undefined>> = {
  DRAFT: 'Rejected by',
  CANCELLED: 'Rejected by',
  PENDING_APPROVAL: 'Last rejected by',
};

interface AppropriationFactsProps {
  appropriation: Appropriation;
  people: ReadonlyMap<string, string>;
  timeZone: string;
}

/** The appropriation's dates, surplus and people. */
export function AppropriationFacts({ appropriation, people, timeZone }: AppropriationFactsProps) {
  const person = (id: string) => people.get(id) ?? `User ${shortId(id)}`;
  const act = (by: string, at: string | null) => {
    if (at === null) return person(by);
    const { date, time } = formatInstant(at, timeZone);
    return `${person(by)}, ${date} ${time}`;
  };
  const { status, limits, submittedBy, decidedBy, reversedBy } = appropriation;
  const items: DescriptionItem[] = [
    { label: 'Year end', value: formatBusinessDate(appropriation.yearEndDate, 'short') },
    { label: 'AGM date', value: formatBusinessDate(appropriation.agmDate, 'short') },
    { label: 'Posting date', value: formatBusinessDate(appropriation.postingDate, 'short') },
    {
      label: 'Surplus for the year',
      value: formatAmount(appropriation.netSurplus, appropriation.functionalCurrencyCode),
    },
    { label: 'Surplus taken', value: labelFor(SURPLUS_SOURCES, appropriation.surplusSource) },
  ];
  const currency = appropriation.functionalCurrencyCode;
  const minimumPercent = appropriation.minimumPercent ?? limits?.minimumPercent ?? null;
  const minimumReserve = limits?.minimumReserve ?? null;
  if (minimumPercent !== null) {
    const share = `${trimTrailingZeros(minimumPercent)}% of the surplus`;
    items.push({
      label: 'Minimum reserve transfer',
      value:
        minimumReserve === null ? share : `${formatAmount(minimumReserve, currency)} (${share})`,
    });
  }
  if (limits !== null && limits.retainedEarnings !== null) {
    items.push({
      label: 'Retained earnings now',
      value: formatAmount(limits.retainedEarnings, currency),
    });
  }
  items.push(
    { label: 'Narrative', value: appropriation.narrative ?? '—' },
    { label: 'Prepared by', value: person(appropriation.createdBy) },
  );
  if (submittedBy !== null) {
    items.push({ label: 'Submitted by', value: act(submittedBy, appropriation.submittedAt) });
  }
  if (decidedBy !== null) {
    items.push({
      label: DECIDER_LABELS[status] ?? 'Approved by',
      value: act(decidedBy, appropriation.decidedAt),
    });
  }
  if (reversedBy !== null) {
    items.push({ label: 'Reversed by', value: act(reversedBy, appropriation.reversedAt) });
  }
  items.push({
    label: 'Appropriation ID',
    value: (
      <Typography component="span" variant="body2">
        <CopyIdButton value={appropriation.id} label="appropriation ID" />
      </Typography>
    ),
  });
  return <DescriptionList items={items} />;
}
