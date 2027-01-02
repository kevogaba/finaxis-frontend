import 'server-only';
import { cache } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { approvableKinds } from '@/modules/accounting/approvals/approvals-rules';
import { countAccountingApprovals } from '@/modules/accounting/approvals/approvals-service';
import { bellNotifications } from '@/modules/administration/approvals/approval-notifications';
import {
  APPROVALS_HREF,
  canCountPendingApprovals,
  canCountUserApprovals,
} from '@/modules/administration/approvals/approval-rules';
import {
  countUserApprovals,
  readPendingCounts,
} from '@/modules/administration/approvals/approval-service';
import {
  decidableDepositKinds,
  DEPOSIT_APPROVALS_PATH,
} from '@/modules/deposits/approvals/deposit-approval-rules';
import { countDepositApprovals } from '@/modules/deposits/approvals/deposit-approval-service';
import {
  decidableLoanKinds,
  LOAN_APPROVALS_PATH,
} from '@/modules/lending/approvals/loan-approval-rules';
import { countLoanApprovals } from '@/modules/lending/approvals/loan-approval-service';
import { APPLICATIONS_PATH, captureAccess } from '@/modules/members/applications/application-rules';
import { listMembers } from '@/modules/members/register/member-service';
import {
  decidableKinds,
  PAYMENT_APPROVALS_PATH,
} from '@/modules/payments/approvals/approval-rules';
import { countPaymentApprovals } from '@/modules/payments/approvals/approval-service';
import type { TenantModuleId } from './tenant-modules';

export type WaitingWork =
  | { kind: 'none' }
  | { kind: 'failed' }
  | { kind: 'waiting'; text: string; action: { href: string; label: string } };

const approvals = (count: number) => `${count} ${count === 1 ? 'approval' : 'approvals'} waiting`;

/** `null`: the count could not be read, which never reads as none. */
function waiting(
  count: number | null,
  text: (count: number) => string,
  action: { href: string; label: string },
): WaitingWork {
  if (count === null) return { kind: 'failed' };
  return count === 0 ? { kind: 'none' } : { kind: 'waiting', text: text(count), action };
}

async function draftsStarted(holder: PermissionHolder): Promise<WaitingWork> {
  if (captureAccess(holder) === 'none') return { kind: 'none' };
  const drafts = await load(listMembers({ status: 'DRAFT', capturedByMe: true, page: 0, size: 1 }));
  return waiting(
    drafts.ok ? drafts.value.page.totalItems : null,
    (count) => `${count} ${count === 1 ? 'draft' : 'drafts'} you started`,
    { href: APPLICATIONS_PATH, label: 'Continue your drafts' },
  );
}

async function accountingApprovals(holder: PermissionHolder): Promise<WaitingWork> {
  if (approvableKinds(holder).length === 0) return { kind: 'none' };
  const count = await load(countAccountingApprovals());
  return waiting(count.ok ? count.value : null, approvals, {
    href: '/accounting/approvals',
    label: 'Review approvals',
  });
}

async function paymentApprovals(holder: PermissionHolder): Promise<WaitingWork> {
  if (decidableKinds(holder).length === 0) return { kind: 'none' };
  const count = await load(countPaymentApprovals());
  return waiting(count.ok ? count.value : null, approvals, {
    href: PAYMENT_APPROVALS_PATH,
    label: 'Review approvals',
  });
}

async function depositApprovals(holder: PermissionHolder): Promise<WaitingWork> {
  if (decidableDepositKinds(holder).length === 0) return { kind: 'none' };
  const count = await load(countDepositApprovals());
  return waiting(count.ok ? count.value : null, approvals, {
    href: DEPOSIT_APPROVALS_PATH,
    label: 'Review approvals',
  });
}

async function loanApprovals(holder: PermissionHolder): Promise<WaitingWork> {
  if (decidableLoanKinds(holder).length === 0) return { kind: 'none' };
  const count = await load(countLoanApprovals());
  return waiting(count.ok ? count.value : null, approvals, {
    href: LOAN_APPROVALS_PATH,
    label: 'Review approvals',
  });
}

/** The bell's own count (`PendingApprovalNotifications`), from the same request-cached reads. */
async function administrationApprovals(holder: PermissionHolder): Promise<WaitingWork> {
  if (!canCountPendingApprovals(holder)) return { kind: 'none' };
  const [pending, users] = await Promise.all([
    load(readPendingCounts()),
    canCountUserApprovals(holder) ? load(countUserApprovals()) : null,
  ]);
  return waiting(bellNotifications({ pending, users }).total, approvals, {
    href: APPROVALS_HREF,
    label: 'Review approvals',
  });
}

const READERS: Record<TenantModuleId, (holder: PermissionHolder) => Promise<WaitingWork>> = {
  members: draftsStarted,
  // No read counts the terms that wait across products (docs/backend-share-gaps.md, SG-1).
  shares: () => Promise.resolve({ kind: 'none' }),
  deposits: depositApprovals,
  loans: loanApprovals,
  payments: paymentApprovals,
  accounting: accountingApprovals,
  administration: administrationApprovals,
};

/** One module's waiting work, read once per request: the card's line and its link both show it. */
export const readWaitingWork = cache(async (id: TenantModuleId): Promise<WaitingWork> => {
  const selected = await getCurrentContextProfile();
  return selected.kind === 'resolved'
    ? READERS[id](permissionHolder(selected.profile))
    : { kind: 'none' };
});
