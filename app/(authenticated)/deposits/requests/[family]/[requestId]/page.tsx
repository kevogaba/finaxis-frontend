import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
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
import { formatInstant, shortId } from '@/lib/format';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { accountPath, memberDepositsPath } from '@/modules/deposits/accounts/deposit-account-rules';
import { getDepositAccount } from '@/modules/deposits/accounts/deposit-account-service';
import {
  decidableDepositKinds,
  DEPOSIT_APPROVALS_PATH,
} from '@/modules/deposits/approvals/deposit-approval-rules';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { familyOfSlug } from '@/modules/deposits/families';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { DepositRequestActions } from '@/modules/deposits/requests/components/deposit-request-actions';
import {
  REQUEST_WORDS,
  requestActs,
  requestSwitch,
} from '@/modules/deposits/requests/deposit-request-rules';
import { getDepositRequest, heldBy } from '@/modules/deposits/requests/deposit-request-service';
import { EarlyEndingCard } from '@/modules/deposits/terms/components/early-ending-card';
import { getEarlyEnding } from '@/modules/deposits/terms/term-service';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';

/** Never whose account it is about: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Request' };

const EYEBROW = 'Deposits and savings · Request';

/** One act asked on an account: what it does, why, and the decision. */
export default async function DepositRequestPage({
  params,
}: {
  params: Promise<{ family: string; requestId: string }>;
}) {
  const { family: slug, requestId } = await params;
  const family = familyOfSlug(slug);
  if (family === null || !UUID_PATTERN.test(requestId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const read = await load(getDepositRequest(family, requestId));
  if (!read.ok) {
    return <DepositProblemPage eyebrow={EYEBROW} title="Request" problem={read.problem} />;
  }
  const request = read.value;
  const { kind, memberId, branchId, accountId, askedBy, decidedBy, decidedAt } = request;
  const own = isSameUser(askedBy, profile.user_id);
  const [timeZone, branches, members, person, secondPerson, account, lifted] = await Promise.all([
    getOrganisationTimeZone(),
    getBranchIndex(),
    readMembers([memberId], holder),
    readPeople([askedBy, decidedBy], profile),
    switchForOwn(own && request.status === 'PENDING', requestSwitch(kind), holder),
    load(getDepositAccount(family, accountId)),
    kind === 'RELEASE_HOLD' ? load(heldBy(family, request)) : null,
  ]);
  const ending =
    kind === 'END_TERM' && request.status === 'PENDING'
      ? await load(getEarlyEnding(accountId))
      : null;
  const branch = branches.get(branchId)?.name ?? `Branch ${shortId(branchId)}`;
  const hold = lifted?.ok ? lifted.value : null;
  // Nobody approves lifting a hold they can't see.
  const unseenHold = lifted !== null && hold === null && request.status === 'PENDING';
  // Nor ends a deposit without seeing what the member loses.
  const unseen = unseenHold || ending?.ok === false;
  const allowed = requestActs(
    family,
    request,
    { holder, userId: profile.user_id, selectedBranchId: context.branch?.id ?? null },
    secondPerson,
    branch,
    account.ok && account.value.account.status === 'CLOSED',
  );
  const acts = unseen ? allowed.acts.filter((act) => act !== 'approve') : allowed.acts;
  const note = unseen
    ? `${unseenHold ? 'The legal hold this request would lift' : 'What the member would lose'} could not be read, so it can’t be approved now. Reload the page to try again.`
    : allowed.note;
  const holdAmount = request.holdAmount ?? hold?.amount ?? null;
  const holdReference = request.holdReference ?? hold?.reference ?? null;
  const member = members.get(memberId);
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const money = (amount: string) => formatMoney(amount, request.currencyCode);
  const details: DescriptionItem[] = [
    {
      label: 'Member',
      value: member ? (
        <Link component={NextLink} href={memberDepositsPath(memberId)}>
          {member.displayName}
        </Link>
      ) : (
        `Member ${shortId(memberId)}`
      ),
    },
    {
      label: 'Account',
      value: (
        <Link component={NextLink} href={accountPath(family, accountId)}>
          {request.accountNumber}
        </Link>
      ),
    },
    { label: 'Branch', value: branch },
    ...(account.ok ? [{ label: 'It holds now', value: money(account.value.account.balance) }] : []),
    ...(holdAmount === null ? [] : [{ label: 'Amount in the order', value: money(holdAmount) }]),
    ...(holdReference === null ? [] : [{ label: 'Court order', value: holdReference }]),
    { label: 'Why', value: request.reason },
    { label: 'Asked by', value: `${person(askedBy)} · ${at(request.askedAt)}` },
    ...(decidedAt === null
      ? []
      : [
          {
            label: request.status === 'WITHDRAWN' ? 'Taken back by' : 'Decided by',
            value: `${decidedBy === null ? 'Not recorded' : person(decidedBy)} · ${at(decidedAt)}${request.selfApproved ? ' · approved their own request' : ''}`,
          },
        ]),
    ...(request.decisionReason === null
      ? []
      : [{ label: 'Reason for rejecting', value: request.decisionReason }]),
    { label: 'Request ID', value: <CopyIdButton value={requestId} label="Request ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={
          decidableDepositKinds(holder).length > 0
            ? { href: DEPOSIT_APPROVALS_PATH, label: 'Back to approvals' }
            : { href: accountPath(family, accountId), label: 'Back to the account' }
        }
        avatar={{ kind: 'icon', icon: <FactCheckOutlined /> }}
        eyebrow={EYEBROW}
        title={REQUEST_WORDS[kind].label}
        subtitle={[member?.displayName, request.accountNumber].filter(Boolean).join(' · ')}
        status={
          <StatusChip
            value={request.status}
            label={request.status === 'WITHDRAWN' ? 'Taken back' : undefined}
          />
        }
        actions={
          acts.length > 0 && (
            <DepositRequestActions
              family={family}
              requestId={requestId}
              kind={kind}
              accountNumber={request.accountNumber}
              acts={acts}
              contextOrganisationId={context.organization.id}
            />
          )
        }
        note={note}
      />
      <PageStack>
        <SectionCard title="Request" description={REQUEST_WORDS[kind].effect}>
          <DescriptionList items={details} />
        </SectionCard>
        {ending && <EarlyEndingCard read={ending} />}
      </PageStack>
    </>
  );
}
