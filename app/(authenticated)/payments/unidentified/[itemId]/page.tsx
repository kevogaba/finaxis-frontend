import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import HelpOutlineOutlined from '@mui/icons-material/HelpOutlineOutlined';
import Alert from '@mui/material/Alert';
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
import { isPositiveAmount } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { canReadPostedJournals } from '@/modules/accounting/posted-journals/posted-rules';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { registeredEmployerOptions } from '@/modules/members/employers/employer-service';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';
import { getAccount } from '@/modules/payments/accounts/settlement-account-service';
import { lateness } from '@/modules/payments/differences/difference-rules';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import {
  RECEIPT_RECORD,
  viewsReceipts,
  viewsSettlementAccounts,
} from '@/modules/payments/payments-permissions';
import {
  CHANNEL_LABELS,
  partName,
  receiptPath,
  typedReference,
} from '@/modules/payments/receipts/receipt-rules';
import {
  readToday,
  employerNames,
  getObligations,
  getReceipt,
  namedParts,
} from '@/modules/payments/receipts/receipt-service';
import { formatCash } from '@/modules/payments/tills/till-rules';
import { carriesForward } from '@/modules/payments/carry-forward/carry-rules';
import { holdOnDay } from '@/modules/payments/carry-forward/carry-service';
import { HoldsTheDay } from '@/modules/payments/carry-forward/components/holds-the-day';
import { ClaimActions } from '@/modules/payments/unidentified/components/claim-actions-bar';
import { ClaimForm } from '@/modules/payments/unidentified/components/claim-form';
import type { Claim } from '@/modules/payments/unidentified/unidentified-contract';
import {
  CLAIM_LABELS,
  claimActs,
  ITEM_LABELS,
  ITEM_TONES,
  KIND_HELP,
  KIND_LABELS,
  saysWhose,
  UNIDENTIFIED_PATH,
} from '@/modules/payments/unidentified/unidentified-rules';
import { getItem, readClaimSwitch } from '@/modules/payments/unidentified/unidentified-service';

/** Never whose it is: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Unidentified money' };

const SECTION = 'Receipts';
const TITLE = 'Unidentified money';
/** The answers shown: the platform keeps every one, the latest first. */
const SHOWN = 10;

interface UnidentifiedItemPageProps {
  params: Promise<{ itemId: string }>;
}

/** Money nobody recognises: how it came, whose somebody says it is, and the decision. */
export default async function UnidentifiedItemPage({ params }: UnidentifiedItemPageProps) {
  const { itemId } = await params;
  if (!UUID_PATTERN.test(itemId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  if (!viewsReceipts(holder)) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={null} />;
  }
  const read = await load(getItem(itemId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title={TITLE} problem={read.problem} />;
  }
  const { item, resolutions } = read.value;
  const claims = resolutions.slice(0, SHOWN);
  const pending = resolutions.find(({ status }) => status === 'PENDING');
  const open = item.status === 'OPEN';
  const answers = open && pending === undefined && saysWhose(holder, item.branchId);
  const contextOrganisationId = selected.context.organization.id;
  const ids = (values: readonly (string | null)[]) => values.filter((id) => id !== null);
  const planned = pending?.kind === 'IDENTIFY' && pending.parts === null ? pending.memberId : null;
  const [came, today, timeZone, branches, members, employers, person, secondPerson, plan, choices] =
    await Promise.all([
      load(getReceipt(item.receiptId)),
      readToday(),
      getOrganisationTimeZone(),
      getBranchIndex(),
      readMembers(ids(claims.map(({ memberId }) => memberId)), holder),
      employerNames(ids(claims.map(({ employerId }) => employerId)), holder),
      readPeople(ids(claims.flatMap((claim) => [claim.requestedBy, claim.decidedBy])), profile),
      readClaimSwitch(pending, profile.user_id, holder),
      // What it would pay is told to people who record money; the approval works it out again.
      planned !== null && canAnywhere(holder, RECEIPT_RECORD)
        ? load(getObligations(planned, item.amount))
        : null,
      answers && canAnywhere(holder, EMPLOYER_VIEW) ? load(registeredEmployerOptions()) : null,
    ]);
  const receipt = came.ok ? came.value.receipt : null;
  const accountId = receipt?.accountId ?? null;
  const [account, statedParts] = await Promise.all([
    accountId !== null && viewsSettlementAccounts(holder) ? load(getAccount(accountId)) : null,
    namedParts(pending?.parts ?? [], holder),
  ]);
  const { acts, note } = pending
    ? claimActs(pending, item, { userId: profile.user_id, holder, secondPerson })
    : { acts: [], note: undefined };
  const cash = (amount: string) => formatCash(amount, item.currencyCode);
  const amount = cash(item.amount);
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const { late, left } = await holdOnDay({ open, settleBy: item.settleBy }, today, holder);
  const subject = { kind: 'UNIDENTIFIED' as const, id: item.id };

  const memberName = (id: string) => {
    const member = members.get(id);
    return [member?.displayName ?? `Member ${shortId(id)}`, member?.memberNumber]
      .filter(Boolean)
      .join(' · ');
  };
  const whose = ({ memberId, employerId, refundReference }: Claim): DescriptionItem[] => [
    ...(memberId === null
      ? []
      : [
          {
            label: 'Member',
            value: members.has(memberId) ? (
              <Link component={NextLink} href={`/members/${memberId}`}>
                {memberName(memberId)}
              </Link>
            ) : (
              memberName(memberId)
            ),
          },
        ]),
    ...(employerId === null
      ? []
      : [
          {
            label: 'Employer',
            value: employers.get(employerId) ?? `Employer ${shortId(employerId)}`,
          },
        ]),
    ...(refundReference === null
      ? []
      : [{ label: 'Reference of the money sent back', value: refundReference }]),
  ];
  const said = (claim: Claim): DescriptionItem[] => [
    { label: 'What it is', value: KIND_LABELS[claim.kind] },
    ...whose(claim),
    { label: 'How they know', value: claim.reason ?? 'Not recorded' },
    { label: 'Said by', value: `${person(claim.requestedBy)} · ${at(claim.requestedAt)}` },
    ...(claim.decidedBy === null || claim.decidedAt === null
      ? []
      : [
          {
            label: `${CLAIM_LABELS[claim.status]} by`,
            value: `${person(claim.decidedBy)} · ${at(claim.decidedAt)}${
              claim.selfApproved ? ' · their own answer' : ''
            }`,
          },
        ]),
    ...(claim.decisionReason === null
      ? []
      : [{ label: 'Reason for rejecting', value: claim.decisionReason }]),
  ];
  const wouldPay: DescriptionItem[] = plan?.ok
    ? [
        ...(plan.value.plan?.parts ?? []).map((part) => ({
          label: partName(
            part.type,
            part.reference,
            plan.value.obligations.find(
              ({ type, reference }) => type === part.type && reference === part.reference,
            )?.name,
          ),
          value: cash(part.amount),
        })),
        ...(plan.value.plan && isPositiveAmount(plan.value.plan.held)
          ? [{ label: 'Held for the member', value: cash(plan.value.plan.held) }]
          : []),
      ]
    : statedParts.map((part) => ({ label: part.name, value: cash(part.amount) }));

  const found: DescriptionItem[] = [
    {
      label: 'Receipt',
      value: (
        <Link component={NextLink} href={receiptPath(item.receiptId)}>
          {receipt?.number ?? `Receipt ${shortId(item.receiptId)}`}
        </Link>
      ),
    },
    {
      label: 'Came to',
      value: account?.ok
        ? account.value.name
        : accountId !== null
          ? `Account ${shortId(accountId)}`
          : receipt
            ? CHANNEL_LABELS[receipt.channel]
            : 'Not read',
    },
    {
      label: 'What the payer wrote',
      value: (came.ok ? came.value.payer : null) ?? 'Nothing',
    },
    {
      label: 'Reference',
      value: (receipt && typedReference(receipt.reference)) ?? 'None',
    },
    ...(receipt
      ? [{ label: 'Date the money came', value: formatBusinessDate(receipt.valueDate, 'long') }]
      : []),
    { label: 'Unidentified since', value: formatBusinessDate(item.openedOn, 'long') },
    { label: 'Branch', value: branches.get(item.branchId)?.name ?? shortId(item.branchId) },
    {
      label: 'Settle by',
      value:
        item.settleBy === null ? 'No last day is set' : formatBusinessDate(item.settleBy, 'long'),
    },
    ...(item.escalatedOn === null
      ? []
      : [{ label: 'Raised to management', value: formatBusinessDate(item.escalatedOn, 'long') }]),
    ...(item.closedOn === null
      ? []
      : [{ label: 'Settled on', value: formatBusinessDate(item.closedOn, 'long') }]),
    ...(item.journalId === null
      ? []
      : [
          {
            label: 'Journal',
            value: canReadPostedJournals(holder) ? (
              <Link component={NextLink} href={`/accounting/journals/${item.journalId}`}>
                Open the journal
              </Link>
            ) : (
              shortId(item.journalId)
            ),
          },
        ]),
    { label: 'Item ID', value: <CopyIdButton value={item.id} label="Item ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={{ href: UNIDENTIFIED_PATH, label: 'Back to unidentified money' }}
        avatar={{ kind: 'icon', icon: <HelpOutlineOutlined /> }}
        eyebrow="Payments · Unidentified money"
        title={amount}
        subtitle={account?.ok ? account.value.name : undefined}
        status={
          pending ? (
            <StatusChip value="PENDING" label="To approve" tone="info" />
          ) : late > 0 ? (
            <StatusChip value="LATE" label={lateness(late)} tone="error" />
          ) : (
            <StatusChip
              value={item.status}
              label={ITEM_LABELS[item.status]}
              tone={ITEM_TONES[item.status]}
            />
          )
        }
        actions={
          pending && acts.length > 0 ? (
            <ClaimActions
              claimId={pending.id}
              subject={amount}
              effect={`${KIND_LABELS[pending.kind]}${
                pending.memberId === null ? '' : `: ${memberName(pending.memberId)}`
              }. ${KIND_HELP[pending.kind]}`}
              acts={acts}
              contextOrganisationId={contextOrganisationId}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        {pending && (
          <SectionCard title="The answer to approve" description={`Times are in ${timeZone}.`}>
            <DescriptionList items={said(pending)} />
          </SectionCard>
        )}
        {pending && wouldPay.length > 0 && (
          <SectionCard
            title="What it would pay"
            description={
              pending.parts === null
                ? 'As the by-laws split it today. The approval works it out again.'
                : 'As whoever gave the answer split it.'
            }
          >
            <DescriptionList items={wouldPay} />
          </SectionCard>
        )}
        {plan !== null && !plan.ok && (
          <Alert severity="warning" role="note">
            We couldn&apos;t work out what this money would pay. Reload the page to see it before
            you approve.
          </Alert>
        )}
        {left !== null && (
          <HoldsTheDay
            subject={subject}
            name={`${amount} nobody recognises`}
            left={left}
            carries={carriesForward(holder)}
            contextOrganisationId={contextOrganisationId}
          />
        )}
        <SectionCard title="The money">
          <DescriptionList items={found} />
        </SectionCard>
        {answers && (
          <SectionCard title="Say whose it is" description="Nothing moves until it is approved.">
            <ClaimForm
              itemId={item.id}
              employers={choices?.ok ? choices.value.options : null}
              employersHelp={
                choices?.ok && choices.value.capped
                  ? 'Only the first 500 employers are listed.'
                  : undefined
              }
              contextOrganisationId={contextOrganisationId}
            />
          </SectionCard>
        )}
        {claims
          .filter((claim) => claim !== pending)
          .map((claim) => (
            <SectionCard
              key={claim.id}
              title={claim.status === 'APPROVED' ? 'How it was settled' : 'An earlier answer'}
              description={`${CLAIM_LABELS[claim.status]}. Times are in ${timeZone}.`}
            >
              <DescriptionList items={said(claim)} />
            </SectionCard>
          ))}
      </PageStack>
    </>
  );
}
