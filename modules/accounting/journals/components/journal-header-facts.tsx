import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import { makerLabel } from '@/modules/administration/approvals/components/request-facts';
import type { ManualJournal } from '../journal-contract';

const NOT_SET_YET = 'Not set — the business date when approved';

function dateValue(value: string | null, status: string): string {
  if (value !== null) return formatBusinessDate(value, 'short');
  return status === 'POSTED' ? 'Not set' : NOT_SET_YET;
}

interface JournalHeaderFactsProps {
  journal: ManualJournal;
  /** The branch's name, or "All branches" at the institution level. */
  branchLabel: string;
  callerId: string;
}

/** The journal's header facts (Details tab). Server Component. */
export function JournalHeaderFacts({ journal, branchLabel, callerId }: JournalHeaderFactsProps) {
  const items: DescriptionItem[] = [
    { label: 'Title', value: journal.title },
    { label: 'Reason', value: journal.narrative || '—' },
    { label: 'External reference', value: journal.externalReference ?? '—' },
    { label: 'Branch', value: branchLabel },
    { label: 'Transaction date', value: dateValue(journal.transactionDate, journal.status) },
    { label: 'Value date', value: dateValue(journal.valueDate, journal.status) },
    { label: 'Posting date', value: dateValue(journal.postingDate, journal.status) },
    { label: 'Prepared by', value: makerLabel(journal.createdBy, callerId) },
    { label: 'Submitted by', value: makerLabel(journal.submittedBy, callerId) },
    { label: 'Approved by', value: makerLabel(journal.approvedBy, callerId) },
  ];
  if (journal.status === 'POSTED' && journal.journalEntryId !== null) {
    items.push({
      label: 'Posted journal',
      value: (
        <>
          <Link component={NextLink} href={`/accounting/journals/${journal.journalEntryId}`}>
            Open the posted journal
          </Link>{' '}
          <CopyIdButton value={journal.journalEntryId} label="posted journal" />
        </>
      ),
    });
  }
  items.push({
    label: 'Journal id',
    value: (
      <Typography component="span" variant="body2">
        <CopyIdButton value={journal.id} label="journal ID" />
      </Typography>
    ),
  });
  return <DescriptionList items={items} />;
}
