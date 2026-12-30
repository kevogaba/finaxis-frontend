import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant, shortId } from '@/lib/format';
import { SettlementAccountActions } from '@/modules/payments/accounts/components/settlement-account-actions';
import { formatCash } from '@/modules/payments/tills/till-rules';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import {
  accountActs,
  ACCOUNTS_PATH,
  KIND_LABELS,
  limitsText,
  numberEnding,
  STATUS_LABELS,
} from '@/modules/payments/accounts/settlement-account-rules';
import {
  accountNames,
  getAccount,
  getAccountBalance,
  readAccountSwitch,
} from '@/modules/payments/accounts/settlement-account-service';

export const metadata: Metadata = { title: 'Bank account or float' };

const POSITION_LABELS = {
  BELOW: 'Less than it should keep',
  WITHIN: 'Within its limits',
  ABOVE: 'More than it should keep',
};

interface AccountPageProps {
  params: Promise<{ accountId: string }>;
}

export default async function AccountPage({ params }: AccountPageProps) {
  const { accountId } = await params;
  if (!UUID_PATTERN.test(accountId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getAccount(accountId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return (
      <PaymentsProblem section="Bank accounts and floats" title="Account" problem={read.problem} />
    );
  }
  const account = read.value;
  const holder = permissionHolder(selected.profile);
  const userId = selected.profile.user_id;
  const [timeZone, branches, names, people, secondPerson, balance] = await Promise.all([
    getOrganisationTimeZone(),
    getBranchIndex(),
    accountNames(account, holder),
    resolveUserNames(
      [account.proposedBy, account.decidedBy, account.closedBy].filter((id) => id !== null),
    ),
    readAccountSwitch(account, userId, holder),
    account.status === 'APPROVED' ? load(getAccountBalance(account.id)) : null,
  ]);
  const { acts, note } = accountActs(account, userId, holder, secondPerson);
  /** Who did something and when, as two rows. */
  const act = (did: string, by: string | null, at: string | null): DescriptionItem[] => {
    if (by === null || at === null) return [];
    const when = formatInstant(at, timeZone);
    return [
      { label: `${did} by`, value: people.get(by) ?? shortId(by) },
      { label: `${did} (${timeZone})`, value: `${when.date} · ${when.time}` },
    ];
  };
  const isPending = account.status === 'PENDING';
  const decided = {
    PENDING: 'Decided',
    REJECTED: 'Rejected',
    WITHDRAWN: 'Withdrawn',
    APPROVED: 'Approved',
  };
  const ending = numberEnding(account.accountNumberMasked);
  return (
    <>
      <RecordHero
        back={{ href: ACCOUNTS_PATH, label: 'Back to bank accounts and floats' }}
        avatar={{ kind: 'icon', icon: <AccountBalanceOutlined /> }}
        eyebrow={`Payments · ${KIND_LABELS[account.kind]}`}
        title={account.name}
        subtitle={ending ? `${account.code} · ${ending}` : account.code}
        status={<StatusChip value={account.status} label={STATUS_LABELS[account.status]} />}
        actions={
          acts.length > 0 ? (
            <SettlementAccountActions
              accountId={account.id}
              subject={account.name}
              acts={acts}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        {balance && (
          <SectionCard
            title="On it now"
            description="What the ledger holds, not what the bank says."
          >
            {balance.ok ? (
              <DescriptionList
                items={[
                  {
                    label: 'Balance',
                    value: formatCash(balance.value.balance, balance.value.currencyCode),
                  },
                  ...(account.floatMinimum === null && account.floatMaximum === null
                    ? []
                    : [
                        {
                          label: 'Against its limits',
                          value: (
                            <StatusChip
                              value={balance.value.position}
                              label={POSITION_LABELS[balance.value.position]}
                              tone={balance.value.position === 'WITHIN' ? 'success' : 'warning'}
                            />
                          ),
                        },
                      ]),
                ]}
              />
            ) : (
              <ErrorState problem={balance.problem} />
            )}
          </SectionCard>
        )}
        <SectionCard
          title="The account"
          description={
            isPending
              ? 'No money can be recorded on it until a second person approves it. None of this can be changed afterwards.'
              : 'None of this can be changed. For another branch, number or mapping set, close this account and add a new one.'
          }
        >
          <DescriptionList
            items={[
              { label: 'Kind', value: KIND_LABELS[account.kind] },
              { label: 'Bank or provider', value: account.providerCode ?? 'Not recorded' },
              { label: 'Account number', value: account.accountNumberMasked ?? 'Not recorded' },
              {
                label: 'Branch',
                value:
                  branches.get(account.branchId)?.name ?? `Branch ${shortId(account.branchId)}`,
              },
              { label: 'Currency', value: account.currencyCode },
              { label: 'Account mapping set', value: names.mappingSet },
              { label: 'Ledger account', value: names.ledgerAccount },
            ]}
          />
        </SectionCard>
        <SectionCard title="Statements, files and limits">
          <DescriptionList
            items={[
              { label: 'Statement layout', value: names.statementLayout ?? 'None' },
              {
                label: 'Statement every working day',
                value: account.statementExpected ? 'Expected' : 'Not expected',
              },
              { label: 'Payment file layout', value: names.payoutLayout ?? 'None' },
              {
                label: 'To keep',
                value: limitsText(account.floatMinimum, account.floatMaximum, account.currencyCode),
              },
            ]}
          />
        </SectionCard>
        <SectionCard title="Details" description="Who proposed it, and who decided.">
          <DescriptionList
            items={[
              ...act('Proposed', account.proposedBy, account.proposedAt),
              ...act(
                account.status === 'CLOSED' || isPending ? 'Approved' : decided[account.status],
                account.decidedBy,
                account.decidedAt,
              ),
              ...(account.decisionReason
                ? [{ label: 'Reason', value: account.decisionReason }]
                : []),
              ...(account.selfApproved
                ? [
                    {
                      label: 'Second person',
                      value: 'None: approved by the person who proposed it',
                    },
                  ]
                : []),
              ...act('Closed', account.closedBy, account.closedAt),
              {
                label: 'Account ID',
                value: <CopyIdButton value={account.id} label="Account ID" />,
              },
            ]}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
