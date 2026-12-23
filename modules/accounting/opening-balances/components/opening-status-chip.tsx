import { StatusChip } from '@/components/data-display/status-chip';
import { labelFor, OPENING_BATCH_STATUSES, openingBatchTone } from '../../reference-data';

/** A batch's status as a chip; an unknown status reads `Unknown (CODE)`, neutral. */
export function OpeningStatusChip({ status }: { status: string }) {
  return (
    <StatusChip
      value={status}
      label={labelFor(OPENING_BATCH_STATUSES, status)}
      tone={openingBatchTone(status)}
    />
  );
}
