'use client';

import {
  DecisionActions,
  type DecisionAct,
} from '../../exchange-rates/components/decision-actions';
import type { DecisionOffer } from '../../exchange-rates/rate-rules';
import {
  approveThresholdAction,
  rejectThresholdAction,
  withdrawThresholdAction,
} from '../threshold-actions';
import type { ThresholdDecision } from '../threshold-rules';

interface ThresholdDecisionActionsProps {
  thresholdId: string;
  /** From `thresholdDecisionOffers`: only what the caller may take, blocked ones with a reason. */
  offers: readonly DecisionOffer<ThresholdDecision>[];
  approveDescription: string;
  contextOrganisationId?: string;
}

/** Approve, reject and withdraw on a pending threshold. */
export function ThresholdDecisionActions({
  thresholdId,
  offers,
  approveDescription,
  contextOrganisationId,
}: ThresholdDecisionActionsProps) {
  const copy: Record<ThresholdDecision, Omit<DecisionAct, 'kind' | 'blockedReason'>> = {
    approve: {
      label: 'Approve',
      title: 'Approve this threshold?',
      description: approveDescription,
      success: 'Threshold approved',
      destructive: false,
      needsReason: false,
      action: approveThresholdAction,
    },
    reject: {
      label: 'Reject',
      title: 'Reject this threshold?',
      description: 'It is closed without being used. The reason is kept on the record.',
      success: 'Threshold rejected',
      destructive: true,
      needsReason: true,
      action: rejectThresholdAction,
    },
    withdraw: {
      label: 'Withdraw',
      title: 'Withdraw this threshold?',
      description: 'It is closed without being used. You can propose it again.',
      success: 'Threshold withdrawn',
      destructive: true,
      needsReason: false,
      action: withdrawThresholdAction,
    },
  };
  return (
    <DecisionActions
      idField="thresholdId"
      recordId={thresholdId}
      contextOrganisationId={contextOrganisationId}
      acts={offers.map((offer) => ({
        ...copy[offer.kind],
        kind: offer.kind,
        blockedReason: offer.reason,
      }))}
    />
  );
}
