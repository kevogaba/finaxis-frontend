import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SwapHorizOutlined from '@mui/icons-material/SwapHorizOutlined';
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
import { formatInstant, shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { getMyTill } from '@/modules/payments/my-till/my-till-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { operatesTills } from '@/modules/payments/payments-permissions';
import { formatCash, tillPath } from '@/modules/payments/tills/till-rules';
import type { Till } from '@/modules/payments/tills/till-contract';
import { TransferActions } from '@/modules/payments/transfers/components/transfer-actions';
import type { TransferStatus } from '@/modules/payments/transfers/transfer-contract';
import {
  tillLabel,
  TRANSFER_STATUS_LABELS,
  TRANSFER_TONES,
  transferActs,
  TRANSFERS_PATH,
} from '@/modules/payments/transfers/transfer-rules';
import {
  getTransfer,
  readEnds,
  readTransferSwitch,
} from '@/modules/payments/transfers/transfer-service';

export const metadata: Metadata = { title: 'Cash between tills' };

const SECTION = 'Cash between tills';
const DECISIONS: Partial<Record<TransferStatus, string>> = {
  WITHDRAWN: 'Withdrawn by',
  REJECTED: 'Rejected by',
};

function TillLink({ till }: { till: Till | undefined }) {
  if (!till) return tillLabel(till);
  return (
    <Link component={NextLink} href={tillPath(till.id)}>
      {till.name}
    </Link>
  );
}

/** One transfer of cash: who asked, who decided, and who counted it in. */
export default async function TransferPage({
  params,
}: {
  params: Promise<{ transferId: string }>;
}) {
  const { transferId } = await params;
  if (!UUID_PATTERN.test(transferId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getTransfer(transferId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Transfer" problem={read.problem} />;
  }
  const transfer = read.value;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const receivable = transfer.status === 'APPROVED' && operatesTills(holder);
  const [timeZone, branches, tills, person, secondPerson, mine] = await Promise.all([
    getOrganisationTimeZone(),
    getBranchIndex(),
    readEnds([transfer]),
    readPeople(
      [transfer.requestedBy, transfer.decidedBy, transfer.receivedBy, transfer.cancelledBy],
      profile,
    ),
    readTransferSwitch(transfer, profile.user_id, holder),
    receivable ? load(getMyTill()) : null,
  ]);
  const from = tills.get(transfer.fromTillId);
  const to = tills.get(transfer.toTillId);
  const branchName = (id: string) => branches.get(id)?.name ?? `Branch ${shortId(id)}`;
  const { acts, note } = transferActs(transfer, {
    userId: profile.user_id,
    holder,
    selectedBranchId: context.branch?.id ?? null,
    from,
    to,
    toBranchName: to ? branchName(to.branchId) : '',
    secondPerson,
    mine: mine?.ok ? mine.value : null,
  });
  const by = (id: string | null, instant: string | null) => {
    if (id === null || instant === null) return null;
    const { date, time } = formatInstant(instant, timeZone);
    return `${person(id)} · ${date} · ${time}`;
  };
  const amount = formatCash(transfer.amount, transfer.currencyCode);
  const step = (label: string, value: string | null): DescriptionItem[] =>
    value === null ? [] : [{ label, value }];
  const decided = by(transfer.decidedBy, transfer.decidedAt);
  const decision =
    decided !== null && transfer.selfApproved ? `${decided} (who asked for it)` : decided;
  const history = [
    ...step('Asked by', by(transfer.requestedBy, transfer.requestedAt)),
    ...step('Reason for asking', transfer.requestReason),
    ...step(DECISIONS[transfer.status] ?? 'Approved by', decision),
    ...step('Reason for rejecting', transfer.decisionReason),
    ...step('Received by', by(transfer.receivedBy, transfer.receivedAt)),
    ...step('Called off by', by(transfer.cancelledBy, transfer.cancelledAt)),
    ...step('Reason for calling it off', transfer.cancelReason),
  ];
  return (
    <>
      <RecordHero
        back={{ href: TRANSFERS_PATH, label: 'Back to cash between tills' }}
        avatar={{ kind: 'icon', icon: <SwapHorizOutlined /> }}
        eyebrow={`Payments · ${SECTION}`}
        title={amount}
        subtitle={`${tillLabel(from)} to ${tillLabel(to)}`}
        status={
          <StatusChip
            value={transfer.status}
            label={TRANSFER_STATUS_LABELS[transfer.status]}
            tone={TRANSFER_TONES[transfer.status]}
          />
        }
        actions={
          acts.length > 0 ? (
            <TransferActions
              transferId={transfer.id}
              subject={`${amount} from ${tillLabel(from)} to ${tillLabel(to)}`}
              currencyCode={transfer.currencyCode}
              acts={acts}
              contextOrganisationId={context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        <SectionCard title="The cash">
          <DescriptionList
            items={[
              { label: 'Amount', value: amount },
              { label: 'From', value: <TillLink till={from} /> },
              { label: 'To', value: <TillLink till={to} /> },
              ...(transfer.journalEntryId !== null && canAnywhere(holder, 'journal.view')
                ? [
                    {
                      label: 'Journal',
                      value: (
                        <Link
                          component={NextLink}
                          href={`/accounting/journals/${transfer.journalEntryId}`}
                        >
                          Open the journal
                        </Link>
                      ),
                    },
                  ]
                : []),
              {
                label: 'Transfer ID',
                value: <CopyIdButton value={transfer.id} label="Transfer ID" />,
              },
            ]}
          />
        </SectionCard>
        <SectionCard title="What happened" description={`Times are in ${timeZone}.`}>
          <DescriptionList items={history} />
        </SectionCard>
      </PageStack>
    </>
  );
}
