import { canAllTenantWide, canAnywhere, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { DATA_REQUEST_APPROVE, DATA_REQUEST_MANAGE, MEMBER_VIEW } from '../members-permissions';
import type { DataRequest } from './request-contract';

export const DATA_REQUESTS_PATH = '/members/data-requests';

/** What a person can record. The platform opens a withdrawal's request itself. */
export const REQUEST_KINDS = ['ACCESS', 'RECTIFICATION', 'ERASURE', 'OBJECTION'] as const;
/** How a request other than an erasure ends. */
export const OUTCOMES = ['FULFILLED', 'PARTLY_FULFILLED', 'NO_ACTION_NEEDED'] as const;

const KINDS: Record<string, { label: string; next: string }> = {
  ACCESS: {
    label: 'Copy of their data',
    next: 'Download what is held about the member, give it to them, then complete the request.',
  },
  RECTIFICATION: {
    label: 'Correction',
    next: 'Correct what is wrong, then complete the request.',
  },
  ERASURE: {
    label: 'Erasure',
    next: 'A second person approves an erasure, and the details are erased at once.',
  },
  OBJECTION: {
    label: 'Objection to a use',
    next: 'Stop the use the member objects to, or refuse with the reason it has to go on.',
  },
  CONSENT_WITHDRAWAL: {
    label: 'Withdrawn consent',
    next: 'The withdrawal is already recorded. Stop the use it covered, then complete the request.',
  },
};
export const kindLabel = (kind: string) => KINDS[kind]?.label ?? humanizeEnum(kind);
export const nextStep = (kind: string) => KINDS[kind]?.next;

const OUTCOME_LABELS: Record<string, string> = {
  FULFILLED: 'Done in full',
  PARTLY_FULFILLED: 'Done in part',
  NO_ACTION_NEEDED: 'Nothing needed doing',
  ERASED: 'Details erased',
};
export const outcomeLabel = (outcome: string) => OUTCOME_LABELS[outcome] ?? humanizeEnum(outcome);

export const managesDataRequests = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews([DATA_REQUEST_MANAGE]));

/** Recording a request starts at the member's record, which needs its own view. */
export const recordsDataRequests = (holder: PermissionHolder) =>
  managesDataRequests(holder) && canAnywhere(holder, MEMBER_VIEW);

const CURRENT = ['ACTIVE', 'DORMANT', 'SUSPENDED', 'EXITING'];
const IN_PROGRESS = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'];

/** Why this person can't approve the erasure, or `null` when the platform may still take it. */
export function erasureBlock(
  { recordedBy, subject }: Pick<DataRequest, 'recordedBy' | 'subject'>,
  callerId: string,
): string | null {
  if (recordedBy === callerId) {
    return 'You recorded this request, so someone else must approve the erasure.';
  }
  if (subject && CURRENT.includes(subject.status)) {
    return "A current member's details can't be erased. Refuse the request, or leave it open until they have left.";
  }
  if (subject && IN_PROGRESS.includes(subject.status)) {
    return "The application is still being decided, so its details can't be erased yet.";
  }
  return null;
}

export type RequestAction = 'complete' | 'refuse' | 'erase';

/** What is open to this person on the request now, and why the erasure is not. */
export function requestActions(
  request: Pick<DataRequest, 'kind' | 'status' | 'recordedBy' | 'subject'>,
  callerId: string,
  holder: PermissionHolder,
): { actions: RequestAction[]; note: string | null } {
  if (request.status !== 'OPEN') return { actions: [], note: null };
  const actions: RequestAction[] = [];
  let note: string | null = null;
  const manages = managesDataRequests(holder);
  if (request.kind === 'ERASURE') {
    if (canAllTenantWide(holder, withViews([DATA_REQUEST_APPROVE]))) {
      note = erasureBlock(request, callerId);
      if (note === null) actions.push('erase');
    }
  } else if (manages) {
    actions.push('complete');
  }
  if (manages) actions.push('refuse');
  return { actions, note };
}
