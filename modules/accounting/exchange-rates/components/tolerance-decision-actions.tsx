'use client';

import type { HeaderAction } from '@/components/data-display/header-actions';
import {
  approveToleranceAction,
  rejectToleranceAction,
  retireToleranceAction,
  withdrawToleranceAction,
} from '../tolerance-actions';
import type { ToleranceDecision } from '../tolerance-rules';
import { DecisionActions, type DecisionAct } from './decision-actions';

interface ToleranceDecisionActionsProps {
  toleranceId: string;
  /** Names the header's menu. */
  subject: string;
  /** What the caller may do now, from `openToleranceDecisions`. */
  decisions: readonly ToleranceDecision[];
  /** Other places to go from here: always in the menu. */
  links?: readonly HeaderAction[];
  approveDescription: string;
  retireDescription: string;
  contextOrganisationId?: string;
}

/** Approve, reject and withdraw on a pending tolerance; retire on the one in force. */
export function ToleranceDecisionActions({
  toleranceId,
  subject,
  decisions,
  links,
  approveDescription,
  retireDescription,
  contextOrganisationId,
}: ToleranceDecisionActionsProps) {
  const copy: Record<ToleranceDecision, Omit<DecisionAct, 'kind'>> = {
    approve: {
      label: 'Approve',
      title: 'Approve this tolerance?',
      description: approveDescription,
      success: 'Tolerance approved',
      destructive: false,
      needsReason: false,
      action: approveToleranceAction,
    },
    reject: {
      label: 'Reject',
      title: 'Reject this tolerance?',
      description: 'It is closed without being used. The reason is kept on the record.',
      success: 'Tolerance rejected',
      destructive: true,
      needsReason: true,
      action: rejectToleranceAction,
    },
    withdraw: {
      label: 'Withdraw',
      title: 'Withdraw this tolerance?',
      description: 'It is closed without being used. You can propose it again.',
      success: 'Tolerance withdrawn',
      destructive: true,
      needsReason: false,
      action: withdrawToleranceAction,
    },
    retire: {
      label: 'Retire',
      title: 'Retire this tolerance?',
      description: retireDescription,
      success: 'Tolerance retired',
      destructive: true,
      needsReason: false,
      action: retireToleranceAction,
    },
  };
  return (
    <DecisionActions
      subject={subject}
      idField="toleranceId"
      recordId={toleranceId}
      contextOrganisationId={contextOrganisationId}
      acts={decisions.map((kind) => ({ ...copy[kind], kind }))}
      links={links}
    />
  );
}
