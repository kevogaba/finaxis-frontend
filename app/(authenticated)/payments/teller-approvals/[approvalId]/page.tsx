import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import GppMaybeOutlined from '@mui/icons-material/GppMaybeOutlined';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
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
import { KeepCurrent } from '@/modules/members/imports/components/keep-current';
import { payCashPath } from '@/modules/payments/cash-out/cash-out-rules';
import { getMyTill, getTillSession } from '@/modules/payments/my-till/my-till-service';
import {
  operatesTills,
  viewsPayouts,
  viewsReceipts,
} from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { payoutPath } from '@/modules/payments/payouts/payout-rules';
import { receiptPath, takeCashPath } from '@/modules/payments/receipts/receipt-rules';
import { TellerApprovalActionsBar } from '@/modules/payments/teller-approvals/components/teller-approval-actions-bar';
import type { TellerApprovalStatus } from '@/modules/payments/teller-approvals/teller-approval-contract';
import {
  OPERATION_LABELS,
  TELLER_APPROVAL_LABELS,
  TELLER_APPROVAL_TONES,
  TELLER_APPROVALS_PATH,
  tellerApprovalActs,
  usableNow,
} from '@/modules/payments/teller-approvals/teller-approval-rules';
import {
  getTellerApproval,
  readLimitSwitch,
} from '@/modules/payments/teller-approvals/teller-approval-service';
import { formatCash, tillPath } from '@/modules/payments/tills/till-rules';
import { getTill } from '@/modules/payments/tills/till-service';

/** Never the member's name: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Above a limit' };

const SECTION = 'Above a limit';
const DECISIONS: Partial<Record<TellerApprovalStatus, string>> = {
  WITHDRAWN: 'Withdrawn by',
  REJECTED: 'Rejected by',
};

/** One request for cash above a teller's own limit: what, for whom, and the decision. */
export default async function TellerApprovalPage({
  params,
}: {
  params: Promise<{ approvalId: string }>;
}) {
  const { approvalId } = await params;
  if (!UUID_PATTERN.test(approvalId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getTellerApproval(approvalId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Request" problem={read.problem} />;
  }
  const approval = read.value;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const own = approval.requestedBy === profile.user_id;
  const [timeZone, branches, session, members, person, secondPerson, mine] = await Promise.all([
    getOrganisationTimeZone(),
    getBranchIndex(),
    load(getTillSession(approval.tillSessionId)),
    readMembers([approval.memberId], holder),
    readPeople([approval.requestedBy, approval.decidedBy], profile),
    readLimitSwitch(approval, profile.user_id, holder),
    own && approval.status === 'APPROVED' && operatesTills(holder) ? load(getMyTill()) : null,
  ]);
  const tillRead = session.ok ? await load(getTill(session.value.tillId)) : null;
  const till = tillRead?.ok ? tillRead.value : null;
  const { acts, note } = tellerApprovalActs(approval, {
    userId: profile.user_id,
    holder,
    branchId: till?.branchId ?? null,
    secondPerson,
  });
  const usable = usableNow(approval, mine?.ok ? mine.value : null);
  const use = !usable
    ? undefined
    : approval.payoutId === null
      ? {
          label: 'Take the cash',
          href: takeCashPath(approval.memberId, approval.amount, approval.id),
        }
      : { label: 'Pay the cash', href: payCashPath(approval.payoutId, approval.id) };
  const member = members.get(approval.memberId);
  const memberName = member?.displayName ?? `Member ${shortId(approval.memberId)}`;
  const amount = formatCash(approval.amount, approval.currencyCode);
  const step = (
    label: string,
    id: string | null,
    instant: string | null,
    extra = '',
  ): DescriptionItem[] => {
    if (id === null || instant === null) return [];
    const { date, time } = formatInstant(instant, timeZone);
    return [{ label, value: `${person(id)}${extra} · ${date} · ${time}` }];
  };
  const taking = approval.operation === 'RECEIPT';
  return (
    <>
      <RecordHero
        back={{ href: TELLER_APPROVALS_PATH, label: 'Back to above a limit' }}
        avatar={{ kind: 'icon', icon: <GppMaybeOutlined /> }}
        eyebrow={`Payments · ${SECTION}`}
        title={amount}
        subtitle={`${OPERATION_LABELS[approval.operation]} ${taking ? 'from' : 'to'} ${memberName}`}
        status={
          <StatusChip
            value={approval.status}
            label={TELLER_APPROVAL_LABELS[approval.status]}
            tone={TELLER_APPROVAL_TONES[approval.status]}
          />
        }
        actions={
          acts.length > 0 || use !== undefined ? (
            <TellerApprovalActionsBar
              approvalId={approval.id}
              subject={`${amount} ${taking ? 'from' : 'to'} ${memberName}`}
              acts={acts}
              {...(use !== undefined && { use })}
              contextOrganisationId={context.organization.id}
            />
          ) : undefined
        }
        note={
          use !== undefined
            ? 'You can do this once, until your till closes, for exactly this member and amount.'
            : note
        }
      />
      {/* The teller waits at the counter for a colleague's decision. */}
      {own && approval.status === 'PENDING' && <KeepCurrent />}
      <PageStack>
        <SectionCard title="What was asked">
          <DescriptionList
            items={[
              { label: 'What', value: OPERATION_LABELS[approval.operation] },
              { label: 'Amount', value: amount },
              {
                label: 'Member',
                value: [memberName, member?.memberNumber].filter(Boolean).join(' · '),
              },
              {
                label: 'Till',
                value: till ? (
                  <>
                    <Link component={NextLink} href={tillPath(till.id)} underline="always">
                      {till.name}
                    </Link>
                    {` · ${branches.get(till.branchId)?.name ?? `Branch ${shortId(till.branchId)}`}`}
                  </>
                ) : (
                  'It couldn’t be read'
                ),
              },
              ...(session.ok
                ? [
                    {
                      label: 'Good for',
                      value: formatBusinessDate(session.value.businessDate, 'long'),
                    },
                  ]
                : []),
              ...(approval.receiptId !== null && viewsReceipts(holder)
                ? [
                    {
                      label: 'Receipt',
                      value: (
                        <Link component={NextLink} href={receiptPath(approval.receiptId)}>
                          Open the receipt
                        </Link>
                      ),
                    },
                  ]
                : []),
              ...(approval.payoutId !== null && viewsPayouts(holder)
                ? [
                    {
                      label: 'Payout',
                      value: (
                        <Link component={NextLink} href={payoutPath(approval.payoutId)}>
                          Open the payout
                        </Link>
                      ),
                    },
                  ]
                : []),
              {
                label: 'Request ID',
                value: <CopyIdButton value={approval.id} label="Request ID" />,
              },
            ]}
          />
        </SectionCard>
        <SectionCard title="What happened" description={`Times are in ${timeZone}.`}>
          <DescriptionList
            items={[
              ...step('Asked by', approval.requestedBy, approval.requestedAt),
              ...step(
                DECISIONS[approval.status] ?? 'Approved by',
                approval.decidedBy,
                approval.decidedAt,
                approval.selfApproved ? ' (who asked for it)' : '',
              ),
              ...(approval.decisionReason === null
                ? []
                : [{ label: 'Reason for rejecting', value: approval.decisionReason }]),
            ]}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
