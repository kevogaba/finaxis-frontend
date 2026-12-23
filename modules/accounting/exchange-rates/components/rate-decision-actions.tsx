'use client';

import { approveRateAction, rejectRateAction, withdrawRateAction } from '../rate-actions';
import type { DecisionOffer } from '../rate-rules';
import { DecisionActions, type DecisionAct } from './decision-actions';

interface RateDecisionActionsProps {
  rateId: string;
  /** From `rateDecisionOffers`: only what the caller may take, each blocked one with its reason. */
  offers: readonly DecisionOffer[];
  /** What approving does, naming the rate it replaces (`approveRateDescription`). */
  approveDescription: string;
  contextOrganisationId?: string;
}

/** Approve, reject and withdraw on a pending exchange rate. */
export function RateDecisionActions({
  rateId,
  offers,
  approveDescription,
  contextOrganisationId,
}: RateDecisionActionsProps) {
  const copy: Record<DecisionOffer['kind'], Omit<DecisionAct, 'kind' | 'blockedReason'>> = {
    approve: {
      label: 'Approve',
      title: 'Approve this exchange rate?',
      description: approveDescription,
      success: 'Exchange rate approved',
      destructive: false,
      needsReason: false,
      action: approveRateAction,
    },
    reject: {
      label: 'Reject',
      title: 'Reject this exchange rate?',
      description: 'It is closed without being used. The reason is kept on the record.',
      success: 'Exchange rate rejected',
      destructive: true,
      needsReason: true,
      action: rejectRateAction,
    },
    withdraw: {
      label: 'Withdraw',
      title: 'Withdraw this exchange rate?',
      description: 'It is closed without being used. You can propose it again.',
      success: 'Exchange rate withdrawn',
      destructive: true,
      needsReason: false,
      action: withdrawRateAction,
    },
  };
  return (
    <DecisionActions
      idField="rateId"
      recordId={rateId}
      contextOrganisationId={contextOrganisationId}
      acts={offers.map((offer) => ({
        ...copy[offer.kind],
        kind: offer.kind,
        blockedReason: offer.reason,
      }))}
    />
  );
}
