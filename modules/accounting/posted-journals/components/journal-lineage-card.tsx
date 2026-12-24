import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { humanizeEnum } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { shortId } from '@/lib/format';
import { POSTING_REQUEST_STATUSES, labelFor } from '@/modules/accounting/reference-data';
import type { JournalLineage } from '../posted-contract';

export interface JournalLineageLinks {
  /** The manual journal a `MANUAL_JOURNAL` source names: its link (`null` without access) and label. */
  manualJournal: { href: string | null; label: string } | null;
  /** The page of the opening batch an `OPENING_BALANCE_BATCH` source names; `null` without access. */
  openingBatchHref?: string | null;
  /** The page of the appropriation a `SURPLUS_APPROPRIATION` source names; `null` without access. */
  appropriationHref?: string | null;
  /** The entry numbers of the linked journals, by id; a missing one shows a short id. */
  numbers: ReadonlyMap<string, string>;
}

interface JournalLineageCardProps {
  /** `null` when the lineage could not be read: the card says so (R17). */
  lineage: JournalLineage | null;
  links: JournalLineageLinks;
}

const UNREADABLE = "The lineage can't be read right now.";

function journalHref(id: string): string {
  return `/accounting/journals/${id}`;
}

/** The posted journal's lineage (R17): its source, the reversal links and the correction. Server Component. */
export function JournalLineageCard({ lineage, links }: JournalLineageCardProps) {
  if (lineage === null) {
    return (
      <SectionCard title="Lineage">
        <Alert severity="warning">{UNREADABLE}</Alert>
      </SectionCard>
    );
  }

  const request = lineage.postingRequest;
  const numberOf = (id: string) => links.numbers.get(id);
  const journalLink = (id: string): ReactNode => {
    const number = numberOf(id);
    return (
      <Link component={NextLink} href={journalHref(id)}>
        {number === undefined ? `Journal ${shortId(id)}` : `Journal ${number}`}
      </Link>
    );
  };

  const fromAccounting = request.sourceModule === 'accounting';
  let source: ReactNode = `${request.sourceModule} · ${humanizeEnum(request.sourceEntityType)}`;
  if (fromAccounting && request.sourceEntityType === 'MANUAL_JOURNAL') {
    const manual = links.manualJournal ?? {
      href: null,
      label: `Manual journal ${shortId(request.sourceEntityId)}`,
    };
    source =
      manual.href === null ? (
        manual.label
      ) : (
        <Link component={NextLink} href={manual.href}>
          {manual.label}
        </Link>
      );
  } else if (fromAccounting && request.sourceEntityType === 'OPENING_BALANCE_BATCH') {
    source = links.openingBatchHref ? (
      <Link component={NextLink} href={links.openingBatchHref}>
        Opening balances
      </Link>
    ) : (
      'Opening balances'
    );
  } else if (fromAccounting && request.sourceEntityType === 'SURPLUS_APPROPRIATION') {
    source = links.appropriationHref ? (
      <Link component={NextLink} href={links.appropriationHref}>
        Surplus appropriation
      </Link>
    ) : (
      'Surplus appropriation'
    );
  } else if (fromAccounting && request.sourceEntityType === 'JOURNAL_REVERSAL') {
    const number = numberOf(request.sourceEntityId);
    source = (
      <Link component={NextLink} href={journalHref(request.sourceEntityId)}>
        {`Reversal of journal ${number ?? shortId(request.sourceEntityId)}`}
      </Link>
    );
  }

  const items: DescriptionItem[] = [
    { label: 'Source', value: source },
    { label: 'Event', value: request.eventCode },
    {
      label: 'Source reference',
      value: (
        <Typography component="span" variant="body2" sx={{ fontFamily: 'monospace' }}>
          {request.sourceReference}
        </Typography>
      ),
    },
    { label: 'Request status', value: labelFor(POSTING_REQUEST_STATUSES, request.status) },
  ];

  const reverses = lineage.journal?.reversesJournalEntryId ?? null;
  if (reverses !== null) items.push({ label: 'Reverses', value: journalLink(reverses) });
  if (lineage.reversedByJournalEntryId !== null) {
    items.push({ label: 'Reversed by', value: journalLink(lineage.reversedByJournalEntryId) });
  }
  if (request.correctsPostingRequestId !== null) {
    items.push({
      label: 'Corrects posting request',
      value: (
        <CopyIdButton value={request.correctsPostingRequestId} label="corrected posting request" />
      ),
    });
  }
  if (lineage.correctedByPostingRequestId !== null) {
    items.push({
      label: 'Corrected by posting request',
      value: (
        <>
          <CopyIdButton
            value={lineage.correctedByPostingRequestId}
            label="replacement posting request"
          />{' '}
          <Typography component="span" variant="body2" sx={{ color: 'text.secondary' }}>
            A replacement posting was made after the reversal.
          </Typography>
        </>
      ),
    });
  }
  if (request.postingRuleVersionId !== null) {
    items.push({
      label: 'Posting rule version',
      value: <CopyIdButton value={request.postingRuleVersionId} label="posting rule version" />,
    });
  }

  return (
    <SectionCard title="Lineage">
      <DescriptionList items={items} />
    </SectionCard>
  );
}
