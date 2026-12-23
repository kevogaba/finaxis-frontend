import { StatusChip } from '@/components/data-display/status-chip';
import { labelFor, MAPPING_SET_STATUSES, mappingSetTone } from '../../reference-data';

export function MappingSetStatusChip({ status }: { status: string }) {
  return (
    <StatusChip
      value={status}
      label={labelFor(MAPPING_SET_STATUSES, status)}
      tone={mappingSetTone(status)}
    />
  );
}
