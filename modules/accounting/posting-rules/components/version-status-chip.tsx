import { StatusChip } from '@/components/data-display/status-chip';
import { labelFor, RULE_VERSION_STATUSES, ruleVersionTone } from '../../reference-data';

export function VersionStatusChip({ status }: { status: string }) {
  return (
    <StatusChip
      value={status}
      label={labelFor(RULE_VERSION_STATUSES, status)}
      tone={ruleVersionTone(status)}
    />
  );
}
