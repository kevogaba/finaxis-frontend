import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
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
import { MY_TILL_PATH } from '@/modules/payments/my-till/my-till-rules';
import { getTillSession } from '@/modules/payments/my-till/my-till-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { viewsSettlementAccounts, viewsTills } from '@/modules/payments/payments-permissions';
import { ReceiptActions } from '@/modules/payments/receipts/components/receipt-actions-bar';
import { ReceiptPartsTable } from '@/modules/payments/receipts/components/receipt-parts-table';
import type { ReceiptStatus } from '@/modules/payments/receipts/receipt-contract';
import {
  CHANNEL_LABELS,
  RECEIPT_STATUS_LABELS,
  RECEIPT_TONES,
  RECEIPTS_PATH,
  typedReference,
} from '@/modules/payments/receipts/receipt-rules';
import {
  employerNames,
  getReceipt,
  getSlip,
  namedParts,
} from '@/modules/payments/receipts/receipt-service';
import { formatCash } from '@/modules/payments/tills/till-rules';
import type { UndoRequest } from '@/modules/payments/undoing/undo-contract';
import { UNIDENTIFIED_PATH } from '@/modules/payments/unidentified/unidentified-rules';
import { undoActs, undoLabel } from '@/modules/payments/undoing/undo-rules';
import { latestUndoRequest, readUndoSwitch } from '@/modules/payments/undoing/undo-service';

/** Never whose it is: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Receipt' };

const SECTION = 'Receipts';

/** Why a receipt pays nothing by itself. */
const WITHOUT_PARTS: Record<ReceiptStatus, string> = {
  ALLOCATED: 'This receipt has paid nothing.',
  UNCLEARED: 'It pays once the bank has the money.',
  IN_SUSPENSE: 'Nobody knows whose money this is yet, so it waits.',
  SPLIT: 'It was shared out over receipts of its own for each member.',
  BOUNCED: 'The cheque bounced, so it paid nothing.',
  REVERSED: 'This receipt was undone, so it pays nothing.',
};

/** What was asked about undoing a receipt, and what became of it. */
function undoDetails(
  request: UndoRequest,
  person: (id: string) => string,
  at: (instant: string) => string,
): DescriptionItem[] {
  const decidedBy = request.status === 'WITHDRAWN' ? 'Withdrawn by' : 'Decided by';
  return [
    { label: 'Result', value: undoLabel(request) },
    { label: 'Asked by', value: `${person(request.requestedBy)} · ${at(request.requestedAt)}` },
    { label: 'Why', value: request.requestReason },
    ...(request.decidedBy === null || request.decidedAt === null
      ? []
      : [{ label: decidedBy, value: `${person(request.decidedBy)} · ${at(request.decidedAt)}` }]),
    ...(request.decisionReason === null
      ? []
      : [{ label: 'Reason for rejecting', value: request.decisionReason }]),
  ];
}

interface ReceiptPageProps {
  params: Promise<{ receiptId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One receipt: what it paid, how it came, and its slip. */
export default async function ReceiptPage({ params, searchParams }: ReceiptPageProps) {
  const { receiptId } = await params;
  if (!UUID_PATTERN.test(receiptId)) notFound();
  const justTaken = (await searchParams).taken === '1';
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getReceipt(receiptId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Receipt" problem={read.problem} />;
  }
  const { receipt, parts, payer } = read.value;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  const { memberId, employerId, accountId } = receipt;
  const [timeZone, branches, members, employers, named, slip, account, asked, day] =
    await Promise.all([
      getOrganisationTimeZone(),
      getBranchIndex(),
      readMembers(memberId === null ? [] : [memberId], holder),
      employerNames(employerId === null ? [] : [employerId], holder),
      namedParts(parts, holder),
      load(getSlip(receiptId)),
      accountId !== null && viewsSettlementAccounts(holder) ? load(getAccount(accountId)) : null,
      load(latestUndoRequest(receiptId)),
      // Cash is given back only while the till that took it is still open.
      receipt.sessionId !== null && viewsTills(holder)
        ? load(getTillSession(receipt.sessionId))
        : null,
    ]);
  const request = asked.ok ? asked.value : null;
  const [person, secondPerson] = await Promise.all([
    readPeople(
      [receipt.recordedBy, request?.requestedBy, request?.decidedBy].filter(
        (id): id is string => typeof id === 'string',
      ),
      profile,
    ),
    readUndoSwitch(request, profile.user_id, holder),
  ]);
  const { acts, note } = undoActs(receipt, {
    ...{ userId: profile.user_id, holder, request, secondPerson },
    tillClosed: day?.ok === true && day.value.status !== 'OPEN',
  });
  const slipParts = slip.ok ? await namedParts(slip.value.parts, holder) : [];
  const branchLabel = (id: string) => branches.get(id)?.name ?? `Branch ${shortId(id)}`;
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const member = memberId === null ? undefined : members.get(memberId);
  const who =
    memberId !== null
      ? [member?.displayName ?? `Member ${shortId(memberId)}`, member?.memberNumber]
          .filter(Boolean)
          .join(' · ')
      : employerId !== null
        ? (employers.get(employerId) ?? `Employer ${shortId(employerId)}`)
        : 'Nobody known';
  const amount = formatCash(receipt.amount, receipt.currencyCode);
  const details: DescriptionItem[] = [
    {
      label: 'Member or employer',
      value:
        member && memberId !== null ? (
          <Link component={NextLink} href={`/members/${memberId}`}>
            {member.displayName}
          </Link>
        ) : (
          who
        ),
    },
    { label: 'Paid by', value: payer ?? (memberId === null ? 'Not recorded' : 'The member') },
    { label: 'Came by', value: CHANNEL_LABELS[receipt.channel] },
    ...(accountId === null
      ? []
      : [
          {
            label: 'Into',
            value: account?.ok ? (
              <Link component={NextLink} href={accountPath(accountId)}>
                {account.value.name}
              </Link>
            ) : (
              `Account ${shortId(accountId)}`
            ),
          },
        ]),
    { label: 'Branch', value: branchLabel(receipt.branchId) },
    { label: 'Business date', value: formatBusinessDate(receipt.businessDate, 'long') },
    ...(receipt.valueDate === receipt.businessDate
      ? []
      : [
          {
            label: 'Date the money came',
            value: formatBusinessDate(receipt.valueDate, 'long'),
          },
        ]),
    { label: 'Reference', value: typedReference(receipt.reference) ?? 'None' },
    { label: 'Recorded by', value: `${person(receipt.recordedBy)} · ${at(receipt.recordedAt)}` },
    ...(receipt.reversedAt === null ? [] : [{ label: 'Undone', value: at(receipt.reversedAt) }]),
    { label: 'Receipt ID', value: <CopyIdButton value={receipt.id} label="Receipt ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={
          justTaken
            ? { href: MY_TILL_PATH, label: 'Back to my till' }
            : { href: RECEIPTS_PATH, label: 'Back to receipts' }
        }
        avatar={{ kind: 'icon', icon: <ReceiptLongOutlined /> }}
        eyebrow={`Payments · Receipt ${receipt.number}`}
        title={justTaken ? `${amount} received` : amount}
        subtitle={who}
        status={
          <StatusChip
            value={receipt.status}
            label={RECEIPT_STATUS_LABELS[receipt.status]}
            tone={RECEIPT_TONES[receipt.status]}
          />
        }
        actions={
          slip.ok || acts.length > 0 ? (
            <ReceiptActions
              receiptNumber={receipt.number}
              slip={slip.ok ? { ...slip.value, parts: slipParts } : null}
              timeZone={timeZone}
              justTaken={justTaken}
              undo={{
                // Nothing is asked twice while what was asked can't be read.
                acts: asked.ok ? acts : [],
                receiptId,
                requestId: request?.id ?? null,
                amount,
                cash: receipt.channel === 'CASH',
                contextOrganisationId: selected.context.organization.id,
              }}
            />
          ) : undefined
        }
        note={
          note ?? (slip.ok ? undefined : 'The slip couldn’t be read. Reload the page to print it.')
        }
      />
      <PageStack>
        <SectionCard title="What it paid">
          {named.length === 0 ? (
            <EmptyState
              title="It has paid nothing"
              description={WITHOUT_PARTS[receipt.status]}
              action={
                receipt.status === 'IN_SUSPENSE' && (
                  <Link component={NextLink} href={UNIDENTIFIED_PATH} variant="body2">
                    See unidentified money
                  </Link>
                )
              }
            />
          ) : (
            <ReceiptPartsTable
              parts={named}
              total={receipt.amount}
              currencyCode={receipt.currencyCode}
              branchLabel={branchLabel}
              opensJournals={canAnywhere(holder, 'journal.view')}
            />
          )}
        </SectionCard>
        {request !== null && (
          <SectionCard title="Request to undo it" description={`Times are in ${timeZone}.`}>
            <DescriptionList items={undoDetails(request, person, at)} />
          </SectionCard>
        )}
        <SectionCard title="Details" description={`Times are in ${timeZone}.`}>
          <DescriptionList items={details} />
        </SectionCard>
      </PageStack>
    </>
  );
}
