import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { StatusChip } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import {
  accountActionPermitted,
  accountActionState,
  canCreateAccount,
  isAccountNotFound,
  type AccountAction,
} from '@/modules/accounting/chart/chart-rules';
import { getAncestry, getGlAccount } from '@/modules/accounting/chart/chart-service';
import {
  AccountActions,
  type AccountActionView,
} from '@/modules/accounting/chart/components/account-actions';
import { AccountRecord } from '@/modules/accounting/chart/components/account-record';
import {
  ACCOUNT_CLASSES,
  GL_ACCOUNT_STATUSES,
  labelFor,
  statusTone,
} from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Account record' };

const EYEBROW = 'Accounting · Account record';
/** The transitions, in the order the action bar shows them. */
const TRANSITIONS: readonly AccountAction[] = [
  'submit',
  'approve',
  'reject',
  'deactivate',
  'cancel',
];

interface AccountRecordPageProps {
  params: Promise<{ accountId: string }>;
}

/**
 * The account record (`/accounting/accounts/[accountId]`): a hero with the status and the action
 * bar, then the details and the hierarchy. An action the holder may take but the status blocks is
 * shown disabled with its reason.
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
  const actions: AccountActionView[] = [
    ...(accountActionPermitted(holder, 'edit')
      ? [{ action: 'edit' as const, ...accountActionState(holder, record, 'edit') }]
      : []),
    ...TRANSITIONS.filter((action) => accountActionPermitted(holder, action)).map((action) => ({
      action,
      ...accountActionState(holder, record, action),
    })),
  ];
  const contextOrganisationId = resolved?.context.organization.id;
  // A child needs an active parent (the platform refuses any other, gl_account_parent_not_active).
  const addChildHref =
    canCreateAccount(holder) && record.status === 'ACTIVE'
      ? `/accounting/accounts/new?parent=${record.id}`
      : undefined;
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
          // Undefined, not an empty element: RecordHero renders its actions band whenever it is
          // set, which would leave an empty band when the holder may act on nothing here.
          actions.length > 0 || addChildHref ? (
            <AccountActions
              accountId={record.id}
              code={record.code}
              actions={actions}
              contextOrganisationId={contextOrganisationId}
              addChildHref={addChildHref}
            />
          ) : undefined
        }
      />
      <AccountRecord account={record} ancestry={ancestry} />
    </>
  );
}
