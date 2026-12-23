'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { BlockedButton } from '@/components/data-display/blocked-button';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { formatInstant } from '@/lib/format';
import { closeRequestDecisionAction } from '../fiscal-actions';
import type { CloseRequest } from '../fiscal-contract';
import type { RequestDecision } from '../fiscal-rules';
import { CLOSE_REQUEST_STATUSES, closeRequestTone, labelFor } from '../../reference-data';
import { requesterLabel } from './request-people';

/** A decision the holder may take on the pending request, and whether it is open now (R3). */
export interface RequestDecisionView {
  decision: RequestDecision;
  allowed: boolean;
  /** Why it is blocked: shown under the disabled button. */
  reason?: string;
}

interface CloseRequestCardProps {
  periodName: string;
  request: CloseRequest;
  /** The caller's user id, or null when it is unknown. */
  callerId: string | null;
  timeZone: string;
  /** The fiscal year this period's close also closes, or `null` for an ordinary period. */
  closesYear?: string | null;
  decisions: readonly RequestDecisionView[];
  contextOrganisationId?: string;
}

interface DecisionCopy {
  label: string;
  title: string;
  description: string;
  success: string;
}

function copyFor(
  decision: RequestDecision,
  name: string,
  closesYear: string | null = null,
): DecisionCopy {
  switch (decision) {
    case 'approve':
      return {
        label: 'Approve and close',
        title:
          closesYear === null
            ? `Approve and close ${name}?`
            : `Approve and close ${name} and ${closesYear}?`,
        description:
          closesYear === null
            ? 'The period closes now.'
            : 'The period and the year close now. Income and expense balances move to retained earnings in closing journals, which can never be reversed.',
        success:
          closesYear === null
            ? 'Request approved: the period is closed'
            : 'Request approved: the fiscal year is closed',
      };
    case 'reject':
      return {
        label: 'Reject',
        title: `Reject the close request for ${name}?`,
        description: 'The period stays open, and its author can ask again.',
        success: 'Request rejected',
      };
    case 'withdraw':
      return {
        label: 'Withdraw',
        title: `Withdraw the close request for ${name}?`,
        description: 'The period stays open.',
        success: 'Request withdrawn',
      };
  }
}

const yesNo = (value: boolean) => (value ? 'Yes' : 'No');

/**
 * The pending close request (R2): who asked and when, why, and the decisions the holder may take.
 * A client component because its decisions bind their Server Actions here (no function crosses
 * from a Server Component); each dialog mints its own idempotency key.
 */
export function CloseRequestCard({
  periodName,
  request,
  callerId,
  timeZone,
  closesYear = null,
  decisions,
  contextOrganisationId,
}: CloseRequestCardProps) {
  const notify = useToast();
  const [open, setOpen] = useState<RequestDecision | null>(null);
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
    { label: 'Requested by', value: requesterLabel(request.requestedBy, callerId) },
    { label: 'Requested', value: `${requestedAt.date}, ${requestedAt.time}` },
    { label: 'Reason', value: request.requestReason },
    { label: 'Close before the period ends', value: yesNo(request.closeBeforePeriodEnd) },
  ];

  return (
    <SectionCard title="Pending close request">
      <Box sx={{ display: 'grid', gap: 3, p: 4.5 }}>
        <DescriptionList items={items} />
        {decisions.length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
            {decisions.map((view) =>
              view.allowed ? (
                <Button
                  key={view.decision}
                  variant={view.decision === 'reject' ? 'outlined' : 'contained'}
                  onClick={() => {
                    setOpen(view.decision);
                  }}
                >
                  {copyFor(view.decision, periodName).label}
                </Button>
              ) : (
                <BlockedButton
                  key={view.decision}
                  label={copyFor(view.decision, periodName).label}
                  reason={view.reason ?? ''}
                />
              ),
            )}
          </Box>
        )}
      </Box>
      {decisions.map((view) => {
        const decision = view.decision;
        const copy = copyFor(decision, periodName, closesYear);
        const bound = (previous: ActionResult | null, formData: FormData) =>
          closeRequestDecisionAction(request.id, decision, previous, formData);
        const onSuccess = () => {
          setOpen(null);
          notify(copy.success);
        };
        const onClose = () => {
          setOpen(null);
        };
        if (decision === 'reject') {
          return (
            <ReasonDialog
              key={decision}
              open={open === decision}
              title={copy.title}
              description={copy.description}
              confirmLabel={copy.label}
              reason="required"
              action={bound}
              onClose={onClose}
              onSuccess={onSuccess}
              contextOrganisationId={contextOrganisationId}
            />
          );
        }
        return (
          <ConfirmDialog
            key={decision}
            open={open === decision}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            action={bound}
            onClose={onClose}
            onSuccess={onSuccess}
            contextOrganisationId={contextOrganisationId}
          />
        );
      })}
    </SectionCard>
  );
}
