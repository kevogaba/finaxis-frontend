import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import OutputOutlined from '@mui/icons-material/OutputOutlined';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { accountPath, memberDepositsPath } from '@/modules/deposits/accounts/deposit-account-rules';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import { NoticeActions } from '@/modules/deposits/withdrawals/components/notice-actions';
import {
  noticeIsOver,
  NOTICES_PATH,
  whereItIs,
  WITHDRAWAL_LABELS,
  WITHDRAWAL_TONES,
  WITHDRAWALS_PATH,
  withdrawsAt,
} from '@/modules/deposits/withdrawals/withdrawal-rules';
import {
  getWithdrawal,
  getWithdrawalOutlook,
  payoutsOf,
} from '@/modules/deposits/withdrawals/withdrawal-service';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { PAYOUT_CHANNEL_LABELS, payoutPath } from '@/modules/payments/payouts/payout-rules';

/** Never whose it is: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Withdrawal' };

const EYEBROW = 'Deposits and savings · Withdrawal';

/** One withdrawal, or the notice of one: what it is and where its money is. */
export default async function WithdrawalPage({
  params,
}: {
  params: Promise<{ withdrawalId: string }>;
}) {
  const { withdrawalId } = await params;
  if (!UUID_PATTERN.test(withdrawalId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const read = await load(getWithdrawal(withdrawalId));
  if (!read.ok) {
    return <DepositProblemPage eyebrow={EYEBROW} title="Withdrawal" problem={read.problem} />;
  }
  const withdrawal = read.value;
  const { memberId, branchId, status, payoutId } = withdrawal;
  const [timeZone, branches, members, person, payouts, today] = await Promise.all([
    getOrganisationTimeZone(),
    getBranchIndex(),
    readMembers([memberId, ...withdrawal.signedBy], holder),
    readPeople([withdrawal.requestedBy], profile),
    payoutsOf([withdrawal], holder),
    depositsToday(holder),
  ]);
  const payout = payoutId === null ? null : (payouts.get(payoutId) ?? null);
  const nameOf = (id: string) => members.get(id)?.displayName ?? `Member ${shortId(id)}`;
  const amount = formatMoney(withdrawal.amount, withdrawal.currencyCode);
  const branch = branches.get(branchId)?.name ?? `Branch ${shortId(branchId)}`;
  const waits = status === 'NOTICE';
  const place = waits ? withdrawsAt(holder, context.branch?.id ?? null, branchId) : 'none';
  // The platform's own business date: who may not read it would get the calendar's from `today`.
  const now = place === 'none' ? null : await load(getWithdrawalOutlook(withdrawal.accountId));
  const over = noticeIsOver(withdrawal, now?.ok ? fromWireDate(now.value.asOf) : today);
  const where = whereItIs(withdrawal, payout);
  const { date, time } = formatInstant(withdrawal.requestedAt, timeZone);
  const day = (value: string) => formatBusinessDate(value, 'short');
  const details: DescriptionItem[] = [
    {
      label: 'Member',
      value: members.has(memberId) ? (
        <Link component={NextLink} href={memberDepositsPath(memberId)}>
          {nameOf(memberId)}
        </Link>
      ) : (
        nameOf(memberId)
      ),
    },
    {
      label: 'Account',
      value: (
        <Link component={NextLink} href={accountPath('savings', withdrawal.accountId)}>
          {withdrawal.accountNumber}
        </Link>
      ),
    },
    { label: 'Branch', value: branch },
    ...(withdrawal.noticeGivenOn === null
      ? []
      : [{ label: 'Notice given on', value: day(withdrawal.noticeGivenOn) }]),
    ...(withdrawal.availableOn === null
      ? []
      : [{ label: 'Can be paid from', value: day(withdrawal.availableOn) }]),
    ...(withdrawal.channel === null
      ? []
      : [{ label: 'Paid by', value: PAYOUT_CHANNEL_LABELS[withdrawal.channel] }]),
    ...(waits || where === null ? [] : [{ label: 'Where it is', value: where }]),
    ...(payout === null
      ? []
      : [
          {
            label: 'Payout',
            value: (
              <Link component={NextLink} href={payoutPath(payout.id)}>
                {payout.number}
              </Link>
            ),
          },
        ]),
    ...(withdrawal.signedBy.length === 0
      ? []
      : [{ label: 'Signed by', value: withdrawal.signedBy.map(nameOf).join(', ') }]),
    {
      label: 'Recorded by',
      value: `${person(withdrawal.requestedBy)} · ${date} · ${time}`,
    },
    { label: 'Withdrawal ID', value: <CopyIdButton value={withdrawalId} label="Withdrawal ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={
          waits
            ? { href: NOTICES_PATH, label: 'Back to notices' }
            : { href: WITHDRAWALS_PATH, label: 'Back to withdrawals' }
        }
        avatar={{ kind: 'icon', icon: <OutputOutlined /> }}
        eyebrow={EYEBROW}
        title={amount}
        subtitle={`${nameOf(memberId)} · ${withdrawal.accountNumber}`}
        status={
          <StatusChip
            value={status}
            label={WITHDRAWAL_LABELS[status]}
            tone={WITHDRAWAL_TONES[status]}
          />
        }
        actions={
          place !== 'none' && (
            <NoticeActions
              withdrawalId={withdrawalId}
              accountNumber={withdrawal.accountNumber}
              payable={over && place === 'ready'}
              contextOrganisationId={context.organization.id}
            />
          )
        }
        note={
          place === 'select-branch' && over
            ? `Select ${branch} to pay it: the money leaves that branch's books.`
            : status === 'RETURNED'
              ? 'The payment didn’t reach the member, so the money and any charge went back into the account.'
              : undefined
        }
      />
      <SectionCard
        title="The withdrawal"
        description={
          waits
            ? 'No money is held for it. When it is paid, the account has to have enough.'
            : `Times are in ${timeZone}.`
        }
      >
        <DescriptionList items={details} />
      </SectionCard>
    </>
  );
}
