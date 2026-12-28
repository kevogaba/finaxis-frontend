import Link from '@mui/material/Link';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import NextLink from '@/components/navigation/next-link';
import { formatAmount } from '@/lib/accounting/money';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import { JOURNAL_ENTRY_TYPES, labelFor } from '@/modules/accounting/reference-data';
import { makerLabel } from '@/modules/administration/approvals/components/request-facts';
import type { PostedJournal } from '../posted-contract';

interface PostedJournalFactsProps {
  journal: PostedJournal;
  /** The branch's name, or "All branches" at the institution level. */
  branchLabel: string;
  /** The organisation's time zone, in which the posted-at instant is shown. */
  timeZone: string;
  callerId: string;
  /** The fiscal period's record, when the holder may read it (`fiscal_period.view`); else copy only. */
  fiscalPeriodHref: string | null;
}

/** The posted journal's facts (R16). Server Component. */
export function PostedJournalFacts({
  journal,
  branchLabel,
  timeZone,
  callerId,
  fiscalPeriodHref,
}: PostedJournalFactsProps) {
  const posted = formatInstant(journal.postedAt, timeZone);
  const items: DescriptionItem[] = [
    { label: 'Entry number', value: journal.entryNumber },
    { label: 'Type', value: labelFor(JOURNAL_ENTRY_TYPES, journal.entryType) },
    { label: 'Posting date', value: formatBusinessDate(journal.postingDate, 'short') },
    { label: 'Business date', value: formatBusinessDate(journal.businessDate, 'short') },
    { label: 'Posted at', value: `${posted.date}, ${posted.time}` },
    { label: 'Posted by', value: makerLabel(journal.postedBy, callerId) },
    // Only a manual journal has these two.
    ...(journal.entryType === 'MANUAL'
      ? [
          { label: 'Prepared by', value: makerLabel(journal.preparedBy, callerId) },
          { label: 'Submitted by', value: makerLabel(journal.submittedBy, callerId) },
        ]
      : []),
    { label: 'Branch', value: branchLabel },
    { label: 'Narrative', value: journal.narrative ?? '—' },
    { label: 'Settlement currency', value: journal.currencyCode },
    { label: 'Functional currency', value: journal.functionalCurrencyCode },
    {
      label: 'Total (functional)',
      value: formatAmount(journal.totalFunctionalAmount, journal.functionalCurrencyCode),
    },
    {
      label: 'Fiscal period',
      value:
        fiscalPeriodHref === null ? (
          <CopyIdButton value={journal.fiscalPeriodId} label="fiscal period" />
        ) : (
          <Link component={NextLink} href={fiscalPeriodHref}>
            View fiscal period
          </Link>
        ),
    },
    {
      label: 'Journal id',
      value: <CopyIdButton value={journal.id} label="journal ID" />,
    },
  ];
  return <DescriptionList items={items} />;
}
