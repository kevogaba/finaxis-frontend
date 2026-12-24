import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import type { RerunKindOutcome } from './failed-job-contract';

/** Client-safe rules of the failed-jobs list. */

const DEFAULT_PAGE_SIZE = 10;

/** One page, in the platform's order: the latest failure first. It has no filter. */
export function failedJobListApiPath(params: URLSearchParams): string {
  return `/api/v1/platform/failed-jobs${toQueryString({ ...parsePaging(params, DEFAULT_PAGE_SIZE) })}`;
}

export function canRerunJobs(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['background_job.rerun']));
}

/** The platform's job kinds (its handlers' names) at the pinned commit. */
const KIND_LABELS = new Map([
  ['ApplicationInvite', 'Send an invitation email'],
  ['BuildDailyBalance', 'Build daily balances'],
  ['InitialAdministratorBootstrap', "Set up an institution's first administrator"],
  ['KeycloakInvitationResend', 'Resend a sign-in invitation'],
  ['KeycloakUserProvisioning', 'Create a sign-in account'],
  ['SendWelcomeEmail', 'Send a welcome email'],
  ['TenantDataRekey', "Re-encrypt an institution's data"],
]);

/** What the job does. A kind added since is spelled out from its name. */
export function jobKindLabel(kind: string): string {
  const known = KIND_LABELS.get(kind);
  if (known !== undefined) return known;
  const words = kind.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The six kinds of integration failure (ADR 0063 decision 7), then the platform's own codes. */
const FAILURE_TEXT = new Map([
  ['UNAVAILABLE', 'The service was down or too slow to answer.'],
  ['RATE_LIMITED', 'The service asked for fewer calls.'],
  ['OUTCOME_UNKNOWN', "The service's answer was lost, so the work may have been done."],
  ['MISCONFIGURED', 'The service refused our credentials or settings, or is switched off.'],
  ['CONFLICT', 'Something already exists that gets in the way.'],
  [
    'REJECTED',
    'The service refused the request and will refuse it again until the cause is fixed.',
  ],
  ['IDENTITY_PROVIDER_FAILED', 'The sign-in service failed.'],
  ['NOT_FOUND', 'A record the job needs is missing.'],
  ['INVALID_STATE', "A record the job needs is in a state that doesn't allow it."],
  ['DATABASE_ERROR', 'The database refused a read or a write.'],
]);

/** A sentence for a failure code (`CODE` or `CODE:KIND`, the kind being the more telling), or null. */
export function failureText(failure: string): string | null {
  return FAILURE_TEXT.get(failure.slice(failure.lastIndexOf(':') + 1)) ?? null;
}

const count = new Intl.NumberFormat('en-GB');

export function rerunKindMessage({ requeued, more }: RerunKindOutcome): string {
  if (requeued === 0) return 'No failed job of this kind was left to run';
  const queued = `${count.format(requeued)} ${requeued === 1 ? 'job' : 'jobs'} queued to run again`;
  return more ? `${queued}. More of this kind are left, so run them all again` : queued;
}
