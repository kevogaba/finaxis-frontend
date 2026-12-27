import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import type { TillSession } from '../till-contract';
import { differenceText, formatCash } from '../till-rules';

/** What a till was counted as on its newest day, and what became of a difference. Nothing until it is
 * counted, unless the day was opened again. */
export function TillCountSection({
  session,
  currencyCode,
  people,
  timeZone,
}: {
  session: TillSession;
  currencyCode: string;
  people: ReadonlyMap<string, string>;
  timeZone: string;
}) {
  const by = (id: string) => people.get(id) ?? shortId(id);
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const items: DescriptionItem[] = [];
  if (session.counted !== null && session.expected !== null) {
    items.push(
      { label: 'Counted', value: formatCash(session.counted, currencyCode) },
      { label: 'Should be there', value: formatCash(session.expected, currencyCode) },
      { label: 'Difference', value: differenceText(session.difference, currencyCode) },
    );
  }
  if (session.differenceReason !== null) {
    items.push({ label: 'Reason given', value: session.differenceReason });
  }
  if (session.differenceDecidedBy !== null && session.differenceDecidedAt !== null) {
    items.push({
      label: 'Difference approved',
      value: `${by(session.differenceDecidedBy)} · ${at(session.differenceDecidedAt)}${
        session.differenceSelfApproved ? ' (the person who held the till)' : ''
      }`,
    });
  }
  if (session.reopenedBy !== null && session.reopenedAt !== null) {
    items.push(
      { label: 'Reopened', value: `${by(session.reopenedBy)} · ${at(session.reopenedAt)}` },
      { label: 'Reason for reopening', value: session.reopenReason },
    );
  }
  if (items.length === 0) return null;
  return (
    <SectionCard
      title="The count"
      description={`${by(session.tellerId)}, ${formatBusinessDate(session.businessDate, 'long')}`}
    >
      <DescriptionList items={items} />
    </SectionCard>
  );
}
