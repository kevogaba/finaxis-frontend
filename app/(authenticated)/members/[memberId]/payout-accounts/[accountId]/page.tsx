import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { getMember } from '@/modules/members/record/member-record-service';
import { memberPaymentsPath } from '@/modules/payments/held/held-rules';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { viewsPayouts } from '@/modules/payments/payments-permissions';
import { OpenAccount } from '@/modules/payments/payout-accounts/components/open-account';
import { PayoutAccountActions } from '@/modules/payments/payout-accounts/components/payout-account-actions';
import {
  accountTitle,
  CHANNEL_NAMES,
  endingOf,
  PAYOUT_ACCOUNT_LABELS,
  PAYOUT_ACCOUNT_TONES,
  payoutAccountActs,
} from '@/modules/payments/payout-accounts/payout-account-rules';
import {
  getMemberPayoutAccounts,
  readPayoutAccountSwitch,
} from '@/modules/payments/payout-accounts/payout-account-service';

const TITLE = 'Payout account';
export const metadata: Metadata = { title: TITLE };

/** One account a member is paid on, or is to be: who proposed it, and the decision. */
export default async function PayoutAccountPage({
  params,
}: {
  params: Promise<{ memberId: string; accountId: string }>;
}) {
  const { memberId, accountId } = await params;
  if (!UUID_PATTERN.test(memberId) || !UUID_PATTERN.test(accountId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsPayouts(holder)) {
    return <PaymentsProblem section="Paying members" title={TITLE} problem={null} />;
  }
  const [member, read] = await Promise.all([
    load(getMember(memberId)),
    load(getMemberPayoutAccounts(memberId)),
  ]);
  const problem = !member.ok ? member.problem : !read.ok ? read.problem : null;
  if (!member.ok || !read.ok) {
    if (problem?.code === 'resource_not_found') notFound();
    return <PaymentsProblem section="Paying members" title={TITLE} problem={problem} />;
  }
  const account = read.value.find(({ id }) => id === accountId);
  if (!account) notFound();
  const { displayName, memberNumber, homeBranchId } = member.value;
  const userId = selected.profile.user_id;
  const [timeZone, person, secondPerson] = await Promise.all([
    getOrganisationTimeZone(),
    readPeople(
      [account.proposedBy, account.decidedBy].filter((id) => id !== null),
      selected.profile,
    ),
    readPayoutAccountSwitch(account, userId, holder),
  ]);
  const { acts, note } = payoutAccountActs(account, userId, holder, homeBranchId, secondPerson);
  const replaced = read.value.find(
    ({ status, channel }) => status === 'APPROVED' && channel === account.channel,
  );
  const pending = account.status === 'PENDING';
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  /** Who did something and when. */
  const act = (did: string, by: string | null, when: string | null): DescriptionItem[] =>
    by === null || when === null
      ? []
      : [{ label: `${did} by`, value: `${person(by)} · ${at(when)}` }];
  const decided = { REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn' };
  return (
    <>
      <RecordHero
        back={{ href: memberPaymentsPath(memberId), label: 'Back to the member’s payments' }}
        avatar={{ kind: 'icon', icon: <PaymentsOutlined /> }}
        eyebrow="Payments · Where a member is paid"
        title={accountTitle(account)}
        subtitle={[displayName, memberNumber].filter(Boolean).join(' · ')}
        status={
          <StatusChip
            value={account.status}
            label={PAYOUT_ACCOUNT_LABELS[account.status]}
            tone={PAYOUT_ACCOUNT_TONES[account.status]}
          />
        }
        actions={
          acts.length > 0 ? (
            <PayoutAccountActions
              memberId={memberId}
              accountId={account.id}
              subject={accountTitle(account)}
              acts={acts}
              replaces={replaced ? `the account ${endingOf(replaced.accountMasked)}` : null}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        {pending && (acts.includes('approve') || acts.includes('reject')) && (
          <SectionCard
            title="Compare it with the member's papers"
            description="The institution's history keeps who opened it and when."
          >
            <OpenAccount memberId={memberId} accountId={account.id} channel={account.channel} />
          </SectionCard>
        )}
        <SectionCard
          title="The account"
          description={
            pending
              ? 'No money goes there until a second person approves it.'
              : 'It can’t be changed. For another number, add a new account.'
          }
        >
          <DescriptionList
            items={[
              { label: 'Kind', value: CHANNEL_NAMES[account.channel] },
              {
                label: account.channel === 'BANK' ? 'Account number' : 'Phone number',
                value: account.accountMasked,
              },
              { label: 'Used first', value: account.preferred ? 'Yes' : 'No' },
              ...(pending && replaced
                ? [
                    {
                      label: 'Replaces, once approved',
                      value: `The account ${endingOf(replaced.accountMasked)}`,
                    },
                  ]
                : []),
            ]}
          />
        </SectionCard>
        <SectionCard title="Details" description={`Times are in ${timeZone}.`}>
          <DescriptionList
            items={[
              ...act('Proposed', account.proposedBy, account.proposedAt),
              ...act(
                account.status === 'REJECTED' || account.status === 'WITHDRAWN'
                  ? decided[account.status]
                  : 'Approved',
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
              ...(account.endedAt
                ? [{ label: 'No longer used since', value: at(account.endedAt) }]
                : []),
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
