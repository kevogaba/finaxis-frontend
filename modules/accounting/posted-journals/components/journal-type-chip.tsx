import { StatusChip } from '@/components/data-display/status-chip';
import {
  JOURNAL_ENTRY_TYPES,
  journalEntryTypeTone,
  labelFor,
} from '@/modules/accounting/reference-data';

interface JournalTypeChipProps {
  type: string;
}

/** A journal's entry type as a chip; an unknown type reads `Unknown (CODE)`, neutral. */
export function JournalTypeChip({ type }: JournalTypeChipProps) {
  return (
    <StatusChip
      value={type}
      label={labelFor(JOURNAL_ENTRY_TYPES, type)}
      tone={journalEntryTypeTone(type)}
    />
  );
}
