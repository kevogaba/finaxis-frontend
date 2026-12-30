import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import HourglassEmptyOutlined from '@mui/icons-material/HourglassEmptyOutlined';
import Alert from '@mui/material/Alert';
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
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { accountPath, memberDepositsPath } from '@/modules/deposits/accounts/deposit-account-rules';
import { getDepositAccount } from '@/modules/deposits/accounts/deposit-account-service';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { Steps } from '@/modules/deposits/components/steps';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import { WaitingRequest } from '@/modules/deposits/requests/components/waiting-request';
import { waitingRequest } from '@/modules/deposits/requests/deposit-request-service';
import { UnclaimedActionsMenu } from '@/modules/deposits/unclaimed/components/unclaimed-actions-menu';
import {
  approvalWords,
  ASSET_LABELS,
  CASE_LABELS,
  CASE_TONES,
  caseActs,
  caseSteps,
  DESTINATION_LABELS,
  UNCLAIMED_PATH,
  whatStopsIt,
} from '@/modules/deposits/unclaimed/unclaimed-rules';
import { getUnclaimedCase } from '@/modules/deposits/unclaimed/unclaimed-service';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { FileDownload } from '@/modules/members/record/components/file-download';
import { DOCUMENT_REFUSALS } from '@/modules/members/record/documents-rules';

/** Never whose it is: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Unclaimed savings' };

const EYEBROW = 'Deposits and savings · Unclaimed savings';
const isoOf = (wire: string | null) => (wire === null ? '' : fromWireDate(wire));

/** One account nobody used: what the law asks for, and where its money goes. */
export default async function UnclaimedCasePage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  if (!UUID_PATTERN.test(caseId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const read = await load(getUnclaimedCase(caseId));
  if (!read.ok) {
    return (
      <DepositProblemPage eyebrow={EYEBROW} title="Unclaimed savings" problem={read.problem} />
    );
  }
  const one = read.value;
  const { accountId, memberId, branchId, status } = one;
  const own = one.proposedBy !== null && isSameUser(one.proposedBy, profile.user_id);
  const [timeZone, branches, members, person, secondPerson, account, today, waiting] =
    await Promise.all([
      getOrganisationTimeZone(),
      getBranchIndex(),
      readMembers([memberId], holder),
      readPeople([one.proposedBy, one.decidedBy], profile),
      switchForOwn(own && status === 'PENDING', 'unclaimed_assets', holder),
      load(getDepositAccount('savings', accountId)),
      depositsToday(holder),
      waitingRequest('savings', accountId),
    ]);
  const found = account.ok ? account.value.account : null;
  const branch = branches.get(branchId)?.name ?? `Branch ${shortId(branchId)}`;
  const stopped = whatStopsIt(one, found);
  const request = waiting.ok ? waiting.value.request : null;
  const { acts, note } = caseActs(one, {
    holder,
    userId: profile.user_id,
    selectedBranchId: context.branch?.id ?? null,
    secondPerson,
    branchName: branch,
    today,
    stopped: stopped !== null,
    returnable: request === null && found !== null && found.status !== 'FROZEN',
  });
  const amount = one.amount ?? found?.balance ?? null;
  const money = amount === null || found === null ? null : formatMoney(amount, found.currencyCode);
  const member = members.get(memberId);
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const day = (wire: string) => formatBusinessDate(wire, 'short');
  const lastUsed = found?.savings?.lastMemberActivityOn ?? null;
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
        <Link component={NextLink} href={accountPath('savings', accountId)}>
          {one.accountNumber}
        </Link>
      ),
    },
    { label: 'Branch', value: branch },
    { label: 'What it is', value: ASSET_LABELS[one.assetClass] },
    ...(lastUsed === null ? [] : [{ label: 'Last used by the member', value: day(lastUsed) }]),
    { label: 'Unclaimed since', value: day(one.presumedOn) },
    { label: 'Where the money goes', value: DESTINATION_LABELS[one.destination] },
    ...(one.proposedBy === null || one.proposedAt === null
      ? []
      : [{ label: 'Proposed by', value: `${person(one.proposedBy)} · ${at(one.proposedAt)}` }]),
    ...(one.decidedBy === null || one.decidedAt === null
      ? []
      : [
          {
            label: 'Approved by',
            value: `${person(one.decidedBy)} · ${at(one.decidedAt)}${one.selfApproved ? ' · approved their own proposal' : ''}`,
          },
        ]),
    ...(one.externalReference === null
      ? []
      : [{ label: 'The authority’s reference', value: one.externalReference }]),
    { label: 'Case ID', value: <CopyIdButton value={caseId} label="Case ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={{ href: UNCLAIMED_PATH, label: 'Back to unclaimed savings' }}
        avatar={{ kind: 'icon', icon: <HourglassEmptyOutlined /> }}
        eyebrow={EYEBROW}
        title={money ?? one.accountNumber}
        subtitle={[member?.displayName, one.accountNumber, branch].filter(Boolean).join(' · ')}
        status={<StatusChip value={status} label={CASE_LABELS[status]} tone={CASE_TONES[status]} />}
        actions={
          acts.length > 0 && (
            <UnclaimedActionsMenu
              caseId={caseId}
              account={{
                ...{ id: accountId, family: 'savings', accountNumber: one.accountNumber },
                currencyCode: found?.currencyCode ?? '',
              }}
              acts={acts}
              notice={{
                memberToldOn: isoOf(one.memberToldOn),
                kinToldOn: isoOf(one.kinToldOn),
                earliest: fromWireDate(one.presumedOn),
                latest: today,
              }}
              minuteAttached={one.minuteAttached}
              approval={approvalWords(one.destination, money)}
              contextOrganisationId={context.organization.id}
            />
          )
        }
        note={note}
      />
      <PageStack>
        {request !== null && <WaitingRequest family="savings" request={request} />}
        {!account.ok && <ErrorState problem={account.problem} />}
        {stopped !== null && <Alert severity="warning">{stopped}</Alert>}
        {one.returnReason !== null && (
          <Alert severity="warning">{`Sent back: ${one.returnReason}`}</Alert>
        )}
        <SectionCard
          title="Steps the law asks for"
          description={approvalWords(one.destination, null)}
        >
          <Steps
            label="Steps the law asks for"
            steps={caseSteps(one, today)}
            minuteAction={
              one.minuteAttached && (
                <FileDownload
                  path={`/api/tenant/unclaimed-savings/${caseId}/meeting-minute`}
                  name="the minute"
                  fileName="general-meeting-minute"
                  refusals={DOCUMENT_REFUSALS}
                />
              )
            }
          />
        </SectionCard>
        <SectionCard title="The account" description={`Times are in ${timeZone}.`}>
          <DescriptionList items={details} />
        </SectionCard>
      </PageStack>
    </>
  );
}
