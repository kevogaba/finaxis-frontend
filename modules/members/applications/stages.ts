import { registerHref } from '../record/member-record-rules';
import { REGISTER_STATUSES } from '../register/member-contract';
import { APPLICATIONS_PATH } from './application-rules';

/** The states of somebody who is not a member yet, or never became one, in the order they pass. The
 * platform lists one status at a time, so each has a tab. */
export const APPLICATION_STAGES = [
  {
    status: 'DRAFT',
    slug: '',
    label: 'Drafts',
    since: 'started',
    noun: { one: 'draft', many: 'drafts' },
    empty: 'No application is being filled in',
  },
  {
    status: 'SUBMITTED',
    slug: 'to-verify',
    label: 'To verify',
    since: 'submitted',
    noun: { one: 'application', many: 'applications' },
    empty: 'No application is waiting for its identity checks',
  },
  {
    status: 'UNDER_REVIEW',
    slug: 'to-decide',
    label: 'To decide',
    since: 'submitted',
    noun: { one: 'application', many: 'applications' },
    empty: 'No application is waiting for a decision',
  },
  {
    status: 'APPROVED',
    slug: 'to-admit',
    label: 'To admit',
    since: 'submitted',
    noun: { one: 'application', many: 'applications' },
    empty: 'No approved applicant is waiting to be admitted',
  },
  {
    status: 'REJECTED',
    slug: 'rejected',
    label: 'Rejected',
    since: 'submitted',
    noun: { one: 'application', many: 'applications' },
    empty: 'No application was rejected',
  },
  {
    status: 'WITHDRAWN',
    slug: 'withdrawn',
    label: 'Withdrawn',
    // Most are withdrawn before anybody submits them.
    since: 'started',
    noun: { one: 'application', many: 'applications' },
    empty: 'No application was withdrawn',
  },
] as const;

export type ApplicationStage = (typeof APPLICATION_STAGES)[number];

const hrefOf = ({ slug }: ApplicationStage) =>
  slug === '' ? APPLICATIONS_PATH : `${APPLICATIONS_PATH}/${slug}`;

/** The list an application of this status is on. */
export function applicationsHref(status: string): string {
  const stage = APPLICATION_STAGES.find((known) => known.status === status);
  return stage ? hrefOf(stage) : APPLICATIONS_PATH;
}

/** The stage an address names. Drafts have the plain address, so no name of their own. */
export const stageOf = (slug: string): ApplicationStage | undefined =>
  slug === '' ? undefined : APPLICATION_STAGES.find((stage) => stage.slug === slug);

export const STAGE_TABS = APPLICATION_STAGES.map((stage) => ({
  href: hrefOf(stage),
  label: stage.label,
}));

/** Where the record leads back to: the register, or the list of the application's stage. */
export const recordBack = (status: string): { href: string; label: string } =>
  REGISTER_STATUSES.some((known) => known === status)
    ? { href: registerHref(status), label: 'Back to the register' }
    : { href: applicationsHref(status), label: 'Back to applications' };
