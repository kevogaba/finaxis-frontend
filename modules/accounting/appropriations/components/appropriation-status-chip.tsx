import { StatusChip } from '@/components/data-display/status-chip';
import { APPROPRIATION_STATUSES, labelFor, openingBatchTone } from '../../reference-data';

/** An appropriation's status as a chip; its statuses, and so their tones, are the opening batch's. */
export function AppropriationStatusChip({ status }: { status: string }) {
  return (
    <StatusChip
      value={status}
      label={labelFor(APPROPRIATION_STATUSES, status)}
      tone={openingBatchTone(status)}
    />
  );
}
