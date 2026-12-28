import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import type { HeaderAction } from '@/components/data-display/header-actions';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import {
  accountNextSteps,
  canCreateAccount,
  isAccountNotFound,
} from '@/modules/accounting/chart/chart-rules';
import { getAncestry, getGlAccount } from '@/modules/accounting/chart/chart-service';
import { canReadThresholds, watchText } from '@/modules/accounting/balance-watch/threshold-rules';
import { readApprovedThresholds } from '@/modules/accounting/balance-watch/threshold-service';
import {
  canClassify,
  classifyBlocked,
  classifyHref,
  missingSchemes,
} from '@/modules/accounting/classification/classification-rules';
import {
  readClassifications,
  readRequirements,
} from '@/modules/accounting/classification/classification-service';
import { ClassificationCard } from '@/modules/accounting/classification/components/classification-card';
import { AccountActions } from '@/modules/accounting/chart/components/account-actions';
import { AccountRecord } from '@/modules/accounting/chart/components/account-record';
import { AccountBalanceCard } from '@/modules/accounting/reports/components/account-balance-card';
import { balanceScope } from '@/modules/accounting/reports/report-rules';
import { getAccountBalance } from '@/modules/accounting/reports/report-service';
import { reportHref } from '@/modules/accounting/reports/report-url';
import {
  ACCOUNT_CLASSES,
  GL_ACCOUNT_STATUSES,
  labelFor,
  statusTone,
} from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Account record' };

const EYEBROW = 'Accounting · Account record';

interface AccountRecordPageProps {
  params: Promise<{ accountId: string }>;
}

/**
 * The account record (`/accounting/accounts/[accountId]`): a hero with the status and the
 * actions open now, then the details, the hierarchy, the reporting lines and the balance.
 */
export default async function AccountRecordPage({ params }: AccountRecordPageProps) {
  const { accountId } = await params;
  if (!UUID_PATTERN.test(accountId)) notFound();

  // The ancestry depends only on the id, so it is read beside the account, not after it.
  const [account, ancestry, selected] = await Promise.all([
    load(getGlAccount(accountId)),
    load(getAncestry(accountId)),
    getCurrentContextProfile(),
  ]);
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);

  if (!holdsAccountingCode(holder, 'gl_account.view')) {
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Account record" />
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  if (!account.ok) {
    if (isAccountNotFound(account.problem.code)) notFound();
    return (
      <>
        <PageHeader eyebrow={EYEBROW} title="Account record" />
        <Paper>
          <ErrorState problem={account.problem} />
        </Paper>
      </>
    );
  }

  const record = account.value;
  // R17: a POSTABLE account's balance shows where the reader may see the view (`balanceScope`).
  const scope =
    record.usage === 'POSTABLE'
      ? balanceScope(holder, resolved?.profile.selected_branch?.id ?? null)
      : null;
  // Header accounts have no reporting lines.
  const [balance, held, requirements] = await Promise.all([
    scope === null ? null : load(getAccountBalance(accountId, scope.branchId)),
    record.usage === 'POSTABLE' ? load(readClassifications(accountId)) : null,
    record.usage === 'POSTABLE' ? load(readRequirements()) : null,
  ]);
  // A threshold judges the balance across all branches, so one branch's balance isn't compared.
  const watch =
    record.balanceWatch !== null &&
    scope?.branchId === null &&
    balance?.ok === true &&
    canReadThresholds(holder)
      ? watchText(
          balance.value.balanceSigned,
          record.balanceWatch,
          await readApprovedThresholds(),
          balance.value.functionalCurrencyCode,
        )
      : null;
  const callerId = resolved?.profile.user_id ?? '';
  const { actions, note } = accountNextSteps(holder, record, callerId);
  const contextOrganisationId = resolved?.context.organization.id;
  const links: HeaderAction[] = [
    ...(canClassify(holder) && classifyBlocked(record) === null
      ? [{ id: 'reporting-lines', label: 'Reporting lines', href: classifyHref(record.id) }]
      : []),
    // A child needs an active parent (the platform refuses any other, gl_account_parent_not_active).
    ...(canCreateAccount(holder) && record.status === 'ACTIVE'
      ? [
          {
            id: 'add-child',
            label: 'Add child account',
            href: `/accounting/accounts/new?parent=${record.id}`,
          },
        ]
      : []),
  ];
  const status = labelFor(GL_ACCOUNT_STATUSES, record.status);

  return (
    <>
      <RecordHero
        back={{ href: '/accounting/accounts', label: 'Back to chart of accounts' }}
        avatar={{ kind: 'icon', icon: <AccountTreeOutlined /> }}
        eyebrow={EYEBROW}
        title={record.name}
        subtitle={`${record.code} · ${labelFor(ACCOUNT_CLASSES, record.accountClass)}`}
        status={
          <StatusChip value={record.status} label={status} tone={statusTone(record.status)} />
        }
        actions={
          actions.length > 0 || links.length > 0 ? (
            <AccountActions
              accountId={record.id}
              name={record.name}
              code={record.code}
              actions={actions}
              links={links}
              contextOrganisationId={contextOrganisationId}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        <AccountRecord account={record} ancestry={ancestry} callerId={callerId} />
        {held !== null && requirements !== null && (
          <ClassificationCard
            held={held}
            missing={
              requirements.ok
                ? {
                    ok: true,
                    value: held.ok
                      ? missingSchemes(record, requirements.value.requiredSchemes, held.value)
                      : [],
                  }
                : requirements
            }
          />
        )}
        {scope !== null && balance !== null && (
          <AccountBalanceCard
            balance={balance.ok ? balance.value : null}
            failure={balance.ok ? null : balanceFailure(balance.problem.code)}
            watch={watch}
            branchLabel={
              scope.branchId === null
                ? 'All branches'
                : (resolved?.profile.selected_branch?.name ?? 'This branch')
            }
            ledgerHref={reportHref(`/accounting/reports/ledger/${record.id}`, {
              branch_id: scope.branchId,
            })}
          />
        )}
      </PageStack>
    </>
  );
}

/** The card's failure sentence for a failed balance read (R17). */
function balanceFailure(code: string | null): 'noBusinessDate' | 'unavailable' {
  return code === 'accounting.business_date_unavailable' || code === 'business_date_unavailable'
    ? 'noBusinessDate'
    : 'unavailable';
}
