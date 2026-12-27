import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatInstant } from '@/lib/format';
import type { CloseRequest } from '../fiscal-contract';
import { CLOSE_REQUEST_STATUSES, closeRequestTone, labelFor } from '../../reference-data';
import { requesterLabel } from './request-people';

interface CloseRequestCardProps {
  request: CloseRequest;
  /** The caller's user id, or null when it is unknown. */
  callerId: string | null;
  timeZone: string;
  /** The names of those who asked and decided, by id. */
  names: ReadonlyMap<string, string>;
}

const yesNo = (value: boolean) => (value ? 'Yes' : 'No');

/** The pending close request (R2): who asked, when and why. Its decisions are in the header. */
export function CloseRequestCard({ request, callerId, timeZone, names }: CloseRequestCardProps) {
  const requestedAt = formatInstant(request.requestedAt, timeZone);
  const items: DescriptionItem[] = [
    {
      label: 'Status',
      value: (
        <StatusChip
          value={request.status}
          label={labelFor(CLOSE_REQUEST_STATUSES, request.status)}
          tone={closeRequestTone(request.status)}
        />
      ),
    },
    { label: 'Requested by', value: requesterLabel(request.requestedBy, callerId, names) },
    { label: 'Requested', value: `${requestedAt.date}, ${requestedAt.time}` },
    { label: 'Reason', value: request.requestReason },
    { label: 'Close before the period ends', value: yesNo(request.closeBeforePeriodEnd) },
  ];

  return (
    <SectionCard title="Pending close request">
      <DescriptionList items={items} />
    </SectionCard>
  );
}
