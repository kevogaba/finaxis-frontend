import { StatusChip } from '@/components/data-display/status-chip';
import { adoptionTone, CHART_TEMPLATE_ADOPTION_STATUSES, labelFor } from '../../reference-data';

export function AdoptionStatusChip({ status }: { status: string }) {
  return (
    <StatusChip
      value={status}
      label={labelFor(CHART_TEMPLATE_ADOPTION_STATUSES, status)}
      tone={adoptionTone(status)}
    />
  );
}
