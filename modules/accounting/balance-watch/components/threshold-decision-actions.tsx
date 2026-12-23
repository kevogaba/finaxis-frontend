'use client';

import type { HeaderAction } from '@/components/data-display/header-actions';
import {
  DecisionActions,
  type DecisionAct,
} from '../../exchange-rates/components/decision-actions';
import type { RateDecision } from '../../exchange-rates/rate-rules';
import {
  approveThresholdAction,
  rejectThresholdAction,
  withdrawThresholdAction,
} from '../threshold-actions';

interface ThresholdDecisionActionsProps {
  thresholdId: string;
  /** Names the header's menu. */
  subject: string;
  /** What the caller may do now, from `openThresholdDecisions`. */
  decisions: readonly RateDecision[];
  /** Other places to go from here: always in the menu. */
  links?: readonly HeaderAction[];
  approveDescription: string;
  contextOrganisationId?: string;
}

/** Approve, reject and withdraw on a pending threshold. */
export function ThresholdDecisionActions({
  thresholdId,
  subject,
  decisions,
  links,
  approveDescription,
  contextOrganisationId,
}: ThresholdDecisionActionsProps) {
  const copy: Record<RateDecision, Omit<DecisionAct, 'kind'>> = {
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
      subject={subject}
      idField="thresholdId"
      recordId={thresholdId}
      contextOrganisationId={contextOrganisationId}
      acts={decisions.map((kind) => ({ ...copy[kind], kind }))}
      links={links}
    />
  );
}
