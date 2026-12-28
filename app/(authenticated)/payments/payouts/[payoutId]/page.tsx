import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant, shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { accountPath } from '@/modules/payments/accounts/settlement-account-rules';
import { getAccount } from '@/modules/payments/accounts/settlement-account-service';
import {
  payCashPath,
  payingRefusal,
  payoutRefusal,
} from '@/modules/payments/cash-out/cash-out-rules';
import { memberPaymentsPath } from '@/modules/payments/held/held-rules';
import { MY_TILL_PATH } from '@/modules/payments/my-till/my-till-rules';
import { getMyTill, getTillSession } from '@/modules/payments/my-till/my-till-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import {
  operatesTills,
  viewsPaymentFiles,
  viewsSettlementAccounts,
  viewsTills,
} from '@/modules/payments/payments-permissions';
import { paymentFilePath } from '@/modules/payments/payment-files/payment-file-rules';
import {
  payoutAccountPath,
  endingOf,
} from '@/modules/payments/payout-accounts/payout-account-rules';
import { getMemberPayoutAccounts } from '@/modules/payments/payout-accounts/payout-account-service';
import { PayoutActions } from '@/modules/payments/payouts/components/payout-actions-bar';
import {
  FAILURE_LABELS,
  paidByFile,
  paidByTeller,
  payoutActs,
  PAYOUT_CHANNEL_LABELS,
  PAYOUT_LABELS,
  payoutNote,
  PAYOUT_TONES,
  PAYOUTS_PATH,
  payoutSource,
} from '@/modules/payments/payouts/payout-rules';
import { getPayout, readPayoutSwitch } from '@/modules/payments/payouts/payout-service';
import { formatCash, tillPath } from '@/modules/payments/tills/till-rules';
import { getTill } from '@/modules/payments/tills/till-service';
import {
  writeChequePath,
  writesChequeOf,
  writtenChequePath,
} from '@/modules/payments/written-cheques/written-cheque-rules';
import { chequeOfPayout } from '@/modules/payments/written-cheques/written-cheque-service';

/** Never whose it is: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Payout' };

const SECTION = 'Paying members';

/** One payout: what it is for, how it leaves, and what became of it. */
export default async function PayoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ payoutId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { payoutId } = await params;
  const returned = (await searchParams).paid === '1';
  if (!UUID_PATTERN.test(payoutId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getPayout(payoutId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Payout" problem={read.problem} />;
  }
  const payout = read.value;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  const { memberId, accountId, channel } = payout;
  // Which account it goes to is settled only when its file is approved.
  const waits = payout.status === 'PENDING' && paidByFile(channel);
  const inCash =
    channel === 'CASH' &&
    (payout.status === 'APPROVED' || paidByTeller(payout)) &&
    operatesTills(holder);
  const [timeZone, branches, members, person, secondPerson, account, accounts, mine, day, written] =
    await Promise.all([
      getOrganisationTimeZone(),
      getBranchIndex(),
      readMembers([memberId], holder),
      readPeople(
        [payout.requestedBy, payout.decidedBy].filter((id) => id !== null),
        profile,
      ),
      readPayoutSwitch(payout, profile.user_id, holder),
      accountId !== null && viewsSettlementAccounts(holder) ? load(getAccount(accountId)) : null,
      waits ? load(getMemberPayoutAccounts(memberId)) : null,
      inCash ? load(getMyTill()) : null,
      payout.sessionId !== null && viewsTills(holder)
        ? load(getTillSession(payout.sessionId))
        : null,
      chequeOfPayout(payout),
    ]);
  const cheque = written.ok ? written.value : null;
  const till = day?.ok ? await load(getTill(day.value.tillId)) : null;
  const held = mine?.ok ? mine.value.held : null;
  const paysIt =
    mine?.ok === true &&
    held !== null &&
    payingRefusal(held, mine.value.businessDate, holder) === null &&
    payoutRefusal(payout, held, holder) === null;
  const payHref = paysIt
    ? payCashPath(payout.id)
    : writesChequeOf(payout, holder) && viewsSettlementAccounts(holder)
      ? writeChequePath(payout.id)
      : null;
  const caller = { userId: profile.user_id, holder, secondPerson };
  const goesTo = accounts?.ok
    ? accounts.value.find((one) => one.status === 'APPROVED' && one.channel === channel)
    : undefined;
  const acts = payoutActs(payout, caller);
  const member = members.get(memberId);
  const name = member?.displayName ?? `Member ${shortId(memberId)}`;
  const amount = formatCash(payout.amount, payout.currencyCode);
  const justPaid = returned && payout.status === 'CONFIRMED' && channel === 'CASH';
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const details: DescriptionItem[] = [
    {
      label: 'Member',
      value: member ? (
        <Link component={NextLink} href={memberPaymentsPath(memberId)}>
          {name}
        </Link>
      ) : (
        name
      ),
    },
    { label: 'For', value: payoutSource(payout.sourceModule) },
    { label: 'Paid by', value: PAYOUT_CHANNEL_LABELS[channel] },
    ...(goesTo
      ? [
          {
            label: 'Goes to',
            value: (
              <Link component={NextLink} href={payoutAccountPath(memberId, goesTo.id)}>
                {`The account ${endingOf(goesTo.accountMasked)}`}
              </Link>
            ),
          },
        ]
      : []),
    {
      label: 'Branch',
      value: branches.get(payout.branchId)?.name ?? `Branch ${shortId(payout.branchId)}`,
    },
    ...(accountId === null
      ? []
      : [
          {
            label: 'Paid from',
            value: account?.ok ? (
              <Link component={NextLink} href={accountPath(accountId)}>
                {account.value.name}
              </Link>
            ) : (
              `Account ${shortId(accountId)}`
            ),
          },
        ]),
    ...(till?.ok
      ? [
          {
            label: 'Paid at',
            value: (
              <Link component={NextLink} href={tillPath(till.value.id)}>
                {till.value.name}
              </Link>
            ),
          },
        ]
      : []),
    ...(written.ok
      ? []
      : [{ label: 'Cheque', value: 'It couldn’t be read. Reload the page to try again.' }]),
    ...(cheque === null
      ? []
      : [
          {
            label: 'Cheque',
            value: (
              <Link component={NextLink} href={writtenChequePath(cheque.id)}>
                {cheque.chequeNumber}
              </Link>
            ),
          },
        ]),
    ...(payout.batchId !== null && viewsPaymentFiles(holder)
      ? [
          {
            label: 'Payment file',
            value: (
              <Link component={NextLink} href={paymentFilePath(payout.batchId)}>
                Open its file
              </Link>
            ),
          },
        ]
      : []),
    ...(payout.externalReference === null
      ? []
      : [{ label: 'Their reference', value: payout.externalReference }]),
  ];
  const history: DescriptionItem[] = [
    {
      label: 'Money released by',
      value: `${person(payout.requestedBy)} · ${at(payout.requestedAt)}`,
    },
    ...(payout.decidedBy === null || payout.decidedAt === null
      ? []
      : [
          {
            label: payout.status === 'CANCELLED' ? 'Cancelled by' : 'Approved by',
            value: `${person(payout.decidedBy)} · ${at(payout.decidedAt)}`,
          },
        ]),
    ...(payout.decisionReason === null ? [] : [{ label: 'Why', value: payout.decisionReason }]),
    ...(payout.failureCode === null
      ? []
      : [{ label: 'Why it failed', value: FAILURE_LABELS[payout.failureCode] }]),
    { label: 'Payout ID', value: <CopyIdButton value={payout.id} label="Payout ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={
          justPaid
            ? { href: MY_TILL_PATH, label: 'Back to my till' }
            : { href: PAYOUTS_PATH, label: 'Back to payouts' }
        }
        avatar={{ kind: 'icon', icon: <PaymentsOutlined /> }}
        eyebrow={`Payments · Payout ${payout.number}`}
        title={justPaid ? `Give the member ${amount}` : amount}
        subtitle={[name, member?.memberNumber].filter(Boolean).join(' · ')}
        status={
          <StatusChip
            value={payout.status}
            label={PAYOUT_LABELS[payout.status]}
            tone={PAYOUT_TONES[payout.status]}
          />
        }
        actions={
          acts.length > 0 || payHref !== null ? (
            <PayoutActions
              payoutId={payout.id}
              rowVersion={payout.rowVersion}
              channel={channel}
              subject={`${amount} to ${name}`}
              acts={acts}
              {...(payHref !== null && { payHref })}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={
          justPaid
            ? 'It is recorded and has left your till, so don’t pay it again.'
            : payoutNote(payout, caller, accounts?.ok ? goesTo !== undefined : null)
        }
      />
      <PageStack>
        <SectionCard title="The payout">
          {!written.ok && <ErrorState problem={written.problem} />}
          <DescriptionList items={details} />
        </SectionCard>
        <SectionCard title="What happened" description={`Times are in ${timeZone}.`}>
          <DescriptionList items={history} />
        </SectionCard>
      </PageStack>
    </>
  );
}
