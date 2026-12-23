'use client';

import type { HeaderAction } from '@/components/data-display/header-actions';
import { approveRateAction, rejectRateAction, withdrawRateAction } from '../rate-actions';
import type { RateDecision } from '../rate-rules';
import { DecisionActions, type DecisionAct } from './decision-actions';

interface RateDecisionActionsProps {
  rateId: string;
  /** Names the header's menu. */
  subject: string;
  /** What the caller may do now, from `openRateDecisions`. */
  decisions: readonly RateDecision[];
  /** Other places to go from here: always in the menu. */
  links?: readonly HeaderAction[];
  /** What approving does, naming the rate it replaces (`approveRateDescription`). */
  approveDescription: string;
  contextOrganisationId?: string;
}

/** Approve, reject and withdraw on a pending exchange rate. */
export function RateDecisionActions({
  rateId,
  subject,
  decisions,
  links,
  approveDescription,
  contextOrganisationId,
}: RateDecisionActionsProps) {
  const copy: Record<RateDecision, Omit<DecisionAct, 'kind'>> = {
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
      subject={subject}
      idField="rateId"
      recordId={rateId}
      contextOrganisationId={contextOrganisationId}
      acts={decisions.map((kind) => ({ ...copy[kind], kind }))}
      links={links}
    />
  );
}
