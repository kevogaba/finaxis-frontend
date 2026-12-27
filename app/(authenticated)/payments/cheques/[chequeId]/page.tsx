import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { accountPath } from '@/modules/payments/accounts/settlement-account-rules';
import { getAccount } from '@/modules/payments/accounts/settlement-account-service';
import { ChequeActions } from '@/modules/payments/cheques/components/cheque-actions-bar';
import {
  BOUNCE_REASON_LABELS,
  CHEQUE_STATUS_LABELS,
  CHEQUE_TONES,
  chequeActs,
  CHEQUES_PATH,
} from '@/modules/payments/cheques/cheque-rules';
import { bounceFee, getReceivedCheque } from '@/modules/payments/cheques/cheque-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { viewsSettlementAccounts } from '@/modules/payments/payments-permissions';
import { receiptPath } from '@/modules/payments/receipts/receipt-rules';
import { formatCash } from '@/modules/payments/tills/till-rules';

/** Never whose it is: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Cheque' };

const SECTION = 'Cheques received';

/** One cheque a member paid with, and what the bank did with it. */
export default async function ChequePage({ params }: { params: Promise<{ chequeId: string }> }) {
  const { chequeId } = await params;
  if (!UUID_PATTERN.test(chequeId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getReceivedCheque(chequeId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Cheque" problem={read.problem} />;
  }
  if (read.value === null) notFound();
  const { cheque, drawer } = read.value;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const { acts, note } = chequeActs(cheque, { userId: profile.user_id, holder });
  const [timeZone, branches, members, person, account, fee] = await Promise.all([
    getOrganisationTimeZone(),
    getBranchIndex(),
    readMembers(cheque.memberId === null ? [] : [cheque.memberId], holder),
    readPeople([cheque.recordedBy], profile),
    viewsSettlementAccounts(holder) ? load(getAccount(cheque.accountId)) : null,
    acts.includes('bounce') ? bounceFee(holder) : null,
  ]);
  const cash = (amount: string) => formatCash(amount, cheque.currencyCode);
  const amount = cash(cheque.amount);
  const member = cheque.memberId === null ? undefined : members.get(cheque.memberId);
  const who =
    cheque.memberId === null
      ? 'Nobody known'
      : [member?.displayName ?? `Member ${shortId(cheque.memberId)}`, member?.memberNumber]
          .filter(Boolean)
          .join(' · ');
  const { date, time } = formatInstant(cheque.recordedAt, timeZone);
  const settled = cheque.settledOn && formatBusinessDate(cheque.settledOn, 'long');
  const outcome: DescriptionItem[] =
    settled === null
      ? []
      : [
          {
            label: cheque.status === 'CLEARED' ? 'The bank had the money' : 'Bounced',
            value: settled,
          },
          ...(cheque.bounceReason === null
            ? []
            : [
                { label: 'Why it bounced', value: BOUNCE_REASON_LABELS[cheque.bounceReason] },
                {
                  label: 'Fee charged',
                  value:
                    cheque.bounceFee === null
                      ? 'None'
                      : `${cash(cheque.bounceFee)}, of which ${cash(cheque.bounceFeePaid ?? '0')} is paid`,
                },
              ]),
          ...(cheque.settledJournalId !== null && canAnywhere(holder, 'journal.view')
            ? [
                {
                  label: 'Journal',
                  value: (
                    <Link
                      component={NextLink}
                      href={`/accounting/journals/${cheque.settledJournalId}`}
                    >
                      Open the journal
                    </Link>
                  ),
                },
              ]
            : []),
        ];
  return (
    <>
      <RecordHero
        back={{ href: CHEQUES_PATH, label: 'Back to cheques received' }}
        avatar={{ kind: 'icon', icon: <PaymentsOutlined /> }}
        eyebrow={`Payments · Cheque ${cheque.chequeNumber}`}
        title={amount}
        subtitle={who}
        status={
          <StatusChip
            value={cheque.status}
            label={CHEQUE_STATUS_LABELS[cheque.status]}
            tone={CHEQUE_TONES[cheque.status]}
          />
        }
        actions={
          acts.length > 0 ? (
            <ChequeActions
              chequeId={cheque.id}
              subject={`Cheque ${cheque.chequeNumber}, ${amount}`}
              fee={
                fee === undefined
                  ? 'The member then owes the fee your by-laws state, if any, unless it was recorded by mistake.'
                  : fee === null
                    ? 'Your by-laws charge no fee.'
                    : `The member then owes the by-laws’ fee of ${formatCash(fee.amount, fee.currency)}, unless it was recorded by mistake.`
              }
              acts={acts}
              contextOrganisationId={context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        {outcome.length > 0 && (
          <SectionCard title="What the bank did">
            <DescriptionList items={outcome} />
          </SectionCard>
        )}
        <SectionCard title="Details" description={`Times are in ${timeZone}.`}>
          <DescriptionList
            items={[
              {
                label: 'Member',
                value:
                  member && cheque.memberId !== null ? (
                    <Link component={NextLink} href={`/members/${cheque.memberId}`}>
                      {member.displayName}
                    </Link>
                  ) : (
                    who
                  ),
              },
              { label: 'Drawn by', value: drawer ?? 'The member' },
              { label: 'Cheque number', value: cheque.chequeNumber },
              { label: 'Bank code', value: cheque.bankCode ?? 'Not recorded' },
              {
                label: 'Date on the cheque',
                value: formatBusinessDate(cheque.chequeDate, 'long'),
              },
              {
                label: 'Paid into',
                value: account?.ok ? (
                  <Link component={NextLink} href={accountPath(cheque.accountId)}>
                    {account.value.name}
                  </Link>
                ) : (
                  `Account ${shortId(cheque.accountId)}`
                ),
              },
              {
                label: 'Branch',
                value: branches.get(cheque.branchId)?.name ?? `Branch ${shortId(cheque.branchId)}`,
              },
              {
                label: 'Receipt',
                value: (
                  <Link component={NextLink} href={receiptPath(cheque.receiptId)}>
                    {cheque.receiptNumber}
                  </Link>
                ),
              },
              {
                label: 'Recorded by',
                value: [
                  cheque.recordedBy === null ? 'Not known' : person(cheque.recordedBy),
                  `${date} · ${time}`,
                ].join(' · '),
              },
              { label: 'Cheque ID', value: <CopyIdButton value={cheque.id} label="Cheque ID" /> },
            ]}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
