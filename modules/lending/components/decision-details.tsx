import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { formatInstant, shortId } from '@/lib/format';
import type { Decision } from '../lending-decision';

interface DecisionDetailsProps {
  decision: Decision;
  /** What the record says beside who proposed and decided it. */
  items: readonly DescriptionItem[];
  id: string;
  idLabel: string;
}

/** Who proposed a record and who decided it. Render it after the record is read, which names them. */
export async function DecisionDetails({ decision, items, id, idLabel }: DecisionDetailsProps) {
  const [people, timeZone] = await Promise.all([
    resolveUserNames([decision.proposedBy, decision.decidedBy].filter((person) => person !== null)),
    getOrganisationTimeZone(),
  ]);
  const person = (userId: string | null) =>
    userId === null ? '—' : (people.get(userId) ?? shortId(userId));
  const at = (iso: string | null) => {
    if (iso === null) return '—';
    const { date, time } = formatInstant(iso, timeZone);
    return `${date} · ${time}`;
  };
  return (
    <SectionCard title="Details" description="When it applies, and who proposed and decided it.">
      <DescriptionList
        items={[
          ...items,
          { label: 'Proposed by', value: person(decision.proposedBy) },
          { label: `Proposed (${timeZone})`, value: at(decision.proposedAt) },
          ...(decision.status === 'PENDING'
            ? []
            : [
                { label: 'Decided by', value: person(decision.decidedBy) },
                { label: `Decided (${timeZone})`, value: at(decision.decidedAt) },
                { label: 'Decision reason', value: decision.decisionReason ?? '—' },
              ]),
          { label: idLabel, value: <CopyIdButton value={id} label={idLabel} /> },
        ]}
      />
    </SectionCard>
  );
}
