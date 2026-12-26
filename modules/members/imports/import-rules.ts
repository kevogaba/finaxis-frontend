import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { humanizeEnum, type StatusTone } from '@/components/data-display/status-chip';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { MEMBER_IMPORT, MEMBER_IMPORT_APPROVE } from '../members-permissions';
import type { MemberImport } from './import-contract';
import { IMPORT_STATUSES, type ImportStatus } from './import-query';

/** A file names members of any branch, so the platform checks all of this tenant-wide, and a read
 * of the imports too needs the view its code implies. */
export const seesImports = (holder: PermissionHolder) =>
  [MEMBER_IMPORT, MEMBER_IMPORT_APPROVE].some((code) =>
    canAllTenantWide(holder, withViews([code])),
  );
export const uploadsImports = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews([MEMBER_IMPORT]));

const LABELS: Record<ImportStatus, { label: string; tone: StatusTone }> = {
  VALIDATING: { label: 'Being checked', tone: 'info' },
  PENDING: { label: 'Pending approval', tone: 'warning' },
  APPROVED: { label: 'Being added', tone: 'info' },
  APPLIED: { label: 'Added', tone: 'success' },
  INVALID: { label: 'Has errors', tone: 'error' },
  REJECTED: { label: 'Rejected', tone: 'error' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'default' },
  FAILED: { label: 'Failed', tone: 'error' },
};
const statusOf = (status: string) => IMPORT_STATUSES.find((known) => known === status);

export function importStatus(status: string): { label: string; tone: StatusTone } {
  const known = statusOf(status);
  return known ? LABELS[known] : { label: humanizeEnum(status), tone: 'default' };
}

/** Whether it keeps the institution from uploading another file. */
export const isOpenImport = (status: string) =>
  status === 'VALIDATING' || status === 'PENDING' || status === 'APPROVED';
/** Whether the platform is working on it, so the page changes without anybody doing anything. */
export const isWorking = (status: string) => status === 'VALIDATING' || status === 'APPROVED';

export interface ImportNote {
  severity: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

const members = (count: number) =>
  count === 1 ? '1 member was' : `${count.toLocaleString('en')} members were`;

/** Where the import is, and what comes next. */
export function importNote({
  status,
  memberCount,
  flaggedCount,
}: Pick<MemberImport, 'status' | 'memberCount' | 'flaggedCount'>): ImportNote {
  switch (statusOf(status)) {
    case 'VALIDATING':
      return {
        severity: 'info',
        text: 'The file is being checked. Nothing is added yet. This page updates by itself.',
      };
    case 'PENDING':
      return {
        severity: 'info',
        text: 'The file can be added to the register. Somebody has to approve it first.',
      };
    case 'APPROVED':
      return {
        severity: 'info',
        text: 'The members are being added to the register. This page updates by itself.',
      };
    case 'APPLIED':
      return {
        severity: 'success',
        text: `${members(memberCount)} added to the register.${
          flaggedCount > 0
            ? ` ${flaggedCount.toLocaleString('en')} of them ${flaggedCount === 1 ? 'needs' : 'need'} a KYC review.`
            : ''
        }`,
      };
    case 'INVALID':
      return {
        severity: 'error',
        text: 'The file has errors, so nothing can be added. Correct them in your own copy and upload it again. The uploaded copy was destroyed.',
      };
    case 'FAILED':
      return {
        severity: 'error',
        text: 'Nothing was added. The file was checked again before its members were added, and it now has errors. Correct them and upload it again.',
      };
    case 'REJECTED':
      return {
        severity: 'warning',
        text: 'The import was rejected, so nothing was added. The uploaded copy was destroyed.',
      };
    case 'WITHDRAWN':
      return {
        severity: 'info',
        text: 'The import was withdrawn, so nothing was added. The uploaded copy was destroyed.',
      };
    case undefined:
      return { severity: 'info', text: humanizeEnum(status) };
  }
}

export type ImportAct = 'approve' | 'reject' | 'withdraw';

/** What this person can do to the import now. */
export function importActs(
  batch: Pick<MemberImport, 'status' | 'proposedBy'>,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): ImportAct[] {
  if (userId === undefined) return [];
  const own = batch.proposedBy === userId;
  // Where the switch can't be read, the platform's refusal explains (MG-26).
  const decides =
    batch.status === 'PENDING' &&
    (!own || secondPerson !== 'on') &&
    canAllTenantWide(holder, withViews([MEMBER_IMPORT_APPROVE]));
  return [
    ...(decides ? (['approve', 'reject'] as const) : []),
    ...(own && isOpenImport(batch.status) && uploadsImports(holder) ? (['withdraw'] as const) : []),
  ];
}

/** Why who could otherwise decide can't. */
export const decisionNote = (
  batch: Pick<MemberImport, 'status' | 'proposedBy'>,
  userId: string | undefined,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): string | undefined =>
  batch.status === 'PENDING' &&
  batch.proposedBy === userId &&
  !importActs(batch, userId, holder, secondPerson).includes('approve')
    ? 'You uploaded this file, so somebody else has to decide.'
    : undefined;
