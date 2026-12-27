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
import { memberPaymentsPath } from '@/modules/payments/held/held-rules';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { viewsSettlementAccounts } from '@/modules/payments/payments-permissions';
import { payoutPath } from '@/modules/payments/payouts/payout-rules';
import { formatCash } from '@/modules/payments/tills/till-rules';
import { WrittenChequeActions } from '@/modules/payments/written-cheques/components/written-cheque-actions-bar';
import {
  WRITTEN_CHEQUES_PATH,
  WRITTEN_STATUS_LABELS,
  WRITTEN_TONES,
  writtenChequeActs,
} from '@/modules/payments/written-cheques/written-cheque-rules';
import { getWrittenCheque } from '@/modules/payments/written-cheques/written-cheque-service';

/** Never whose it is: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Cheque' };

const SECTION = 'Paying members';

/** One cheque the institution wrote, and what became of it. */
export default async function WrittenChequePage({
  params,
}: {
  params: Promise<{ chequeId: string }>;
}) {
  const { chequeId } = await params;
  if (!UUID_PATTERN.test(chequeId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getWrittenCheque(chequeId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Cheque" problem={read.problem} />;
  }
  if (read.value === null) notFound();
  const cheque = read.value;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const { acts, note } = writtenChequeActs(cheque, { userId: profile.user_id, holder });
  const [timeZone, branches, members, person, account] = await Promise.all([
    getOrganisationTimeZone(),
    getBranchIndex(),
    readMembers([cheque.memberId], holder),
    readPeople(
      [cheque.recordedBy].filter((id) => id !== null),
      profile,
    ),
    viewsSettlementAccounts(holder) ? load(getAccount(cheque.accountId)) : null,
  ]);
  const amount = formatCash(cheque.amount, cheque.currencyCode);
  const member = members.get(cheque.memberId);
  const name = member?.displayName ?? `Member ${shortId(cheque.memberId)}`;
  const { date, time } = formatInstant(cheque.recordedAt, timeZone);
  const outcome: DescriptionItem[] =
    cheque.settledOn === null
      ? []
      : [
          {
            label: cheque.status === 'PRESENTED' ? 'The bank paid it' : 'Cancelled',
            value: formatBusinessDate(cheque.settledOn, 'long'),
          },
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
        back={{ href: WRITTEN_CHEQUES_PATH, label: 'Back to cheques written' }}
        avatar={{ kind: 'icon', icon: <PaymentsOutlined /> }}
        eyebrow={`Payments · Cheque ${cheque.chequeNumber}`}
        title={amount}
        subtitle={[name, member?.memberNumber].filter(Boolean).join(' · ')}
        status={
          <StatusChip
            value={cheque.status}
            label={WRITTEN_STATUS_LABELS[cheque.status]}
            tone={WRITTEN_TONES[cheque.status]}
          />
        }
        actions={
          acts.length > 0 ? (
            <WrittenChequeActions
              chequeId={cheque.id}
              subject={`Cheque ${cheque.chequeNumber}, ${amount}`}
              acts={acts}
              contextOrganisationId={context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        {outcome.length > 0 && (
          <SectionCard title="What became of it">
            <DescriptionList items={outcome} />
          </SectionCard>
        )}
        <SectionCard title="Details" description={`Times are in ${timeZone}.`}>
          <DescriptionList
            items={[
              {
                label: 'Written to',
                value: member ? (
                  <Link component={NextLink} href={memberPaymentsPath(cheque.memberId)}>
                    {name}
                  </Link>
                ) : (
                  name
                ),
              },
              {
                label: 'For payout',
                value: (
                  <Link component={NextLink} href={payoutPath(cheque.payoutId)}>
                    {cheque.payoutNumber}
                  </Link>
                ),
              },
              { label: 'Cheque number', value: cheque.chequeNumber },
              {
                label: 'Written on',
                value: account?.ok ? (
                  <Link component={NextLink} href={accountPath(cheque.accountId)}>
                    {account.value.name}
                  </Link>
                ) : (
                  `Account ${shortId(cheque.accountId)}`
                ),
              },
              {
                label: 'Business date',
                value: formatBusinessDate(cheque.writtenOn, 'long'),
              },
              {
                label: 'Branch',
                value: branches.get(cheque.branchId)?.name ?? `Branch ${shortId(cheque.branchId)}`,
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
