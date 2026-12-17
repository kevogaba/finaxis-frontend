import { StatusChip } from '@/components/data-display/status-chip';
import { labelFor, MANUAL_JOURNAL_STATUSES, manualJournalTone } from '../../reference-data';

interface JournalStatusChipProps {
  status: string;
}

/** A manual journal's status as a chip; an unknown status reads `Unknown (CODE)`, neutral. */
export function JournalStatusChip({ status }: JournalStatusChipProps) {
  return (
    <StatusChip
      value={status}
      label={labelFor(MANUAL_JOURNAL_STATUSES, status)}
      tone={manualJournalTone(status)}
    />
  );
}
