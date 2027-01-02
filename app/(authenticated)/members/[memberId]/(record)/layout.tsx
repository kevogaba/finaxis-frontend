import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { StatusChip } from '@/components/data-display/status-chip';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { memberDepositsPath } from '@/modules/deposits/accounts/deposit-account-rules';
import { accountFamilies } from '@/modules/deposits/deposits-permissions';
import { memberLoansPath, viewsLoans } from '@/modules/lending/loans/loan-rules';
import {
  applicationActs,
  branchNote,
  canVerify,
  isOwnApplication,
  type ApplicationAct,
} from '@/modules/members/applications/acts';
import { recordBack } from '@/modules/members/applications/stages';
import { MemberActionsBar } from '@/modules/members/applications/components/member-actions-bar';
import { getAdmissionFee } from '@/modules/members/admission/fee-service';
import { admissionBlock, feeSentence, feeWarning } from '@/modules/members/admission/fee-rules';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import {
  DRAFT_NOTE,
  isErased,
  nextDraftSection,
  sectionAction,
  showsRelatedParties,
} from '@/modules/members/applications/application-rules';
import { editBlockFor, readDraftProgress } from '@/modules/members/applications/draft-access';
import { KycHeader } from '@/modules/members/kyc/components/kyc-header';
import { kycReviewsHref } from '@/modules/members/kyc/kyc-query';
import { isOpenReview, kycActs } from '@/modules/members/kyc/kyc-rules';
import { getLatestReview, getReviewReadiness } from '@/modules/members/kyc/kyc-service';
import { recordsDataRequests } from '@/modules/members/data-requests/request-rules';
import {
  getMember,
  getMemberIdentifiers,
  getMemberRelatedParties,
} from '@/modules/members/record/member-record-service';
import { needsCheck } from '@/modules/members/verification/verification-rules';
import { StatusHeader } from '@/modules/members/status/components/status-header';
import { statusChangesHref } from '@/modules/members/status/status-query';
import { statusActs, statusAsk, waitingStatusNote } from '@/modules/members/status/status-rules';
import { getLatestStatusRequest } from '@/modules/members/status/status-service';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { ExitHeader } from '@/modules/members/exits/components/exit-header';
import { exitsHref, newExitHref } from '@/modules/members/exits/exit-query';
import { exitActs, leavingNote, recordsExits } from '@/modules/members/exits/exit-rules';
import { getLatestExit, readExitSwitch } from '@/modules/members/exits/exit-service';
import {
  hasNextOfKin,
  isIndividual,
  memberTypeLabel,
} from '@/modules/members/register/member-rules';
import { memberPaymentsPath } from '@/modules/payments/held/held-rules';
import { viewsPayouts, viewsReceipts } from '@/modules/payments/payments-permissions';
import { memberSharesPath } from '@/modules/shares/accounts/share-account-rules';
import { viewsShareAccounts } from '@/modules/shares/shares-permissions';

/** Never the member's name: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Member record' };

const PENDING_CHANGE =
  'A change to this record is waiting for a second person. See it under Changes.';

/** The stages an application is decided at. */
const DECIDED: readonly string[] = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'];

const NOTHING = { ok: true, value: null } as const;

interface MemberRecordLayoutProps {
  children: ReactNode;
  params: Promise<{ memberId: string }>;
}

/** Record shell: the member is read once here; each tab reads its own data. */
export default async function MemberRecordLayout({ children, params }: MemberRecordLayoutProps) {
  const { memberId } = await params;
  if (!UUID_PATTERN.test(memberId)) notFound();
  const [member, selected] = await Promise.all([
    load(getMember(memberId)),
    getCurrentContextProfile(),
  ]);

  if (!member.ok) {
    if (member.problem.code === 'resource_not_found') notFound();
    return (
      <>
        <PageHeader eyebrow="Members · Member record" title="Member record" />
        <Paper>
          {/* A branch-scoped reader gets 403, never 404, for a member they can't reach. */}
          {member.problem.code === 'forbidden' ? (
            <ForbiddenState description="You don't have access to this member." />
          ) : (
            <MemberReadProblem problem={member.problem} />
          )}
        </Paper>
      </>
    );
  }

  const record = member.value;
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const block = editBlockFor(record, profile);
  const progress = block === null ? await readDraftProgress(record, profile) : null;
  const section = progress && nextDraftSection(progress.sections);
  // Offered once nothing is missing, as far as the platform can tell: it would refuse it otherwise.
  const complete = typeof progress?.checked === 'object' && progress.checked?.complete === true;
  const holder = permissionHolder(profile);
  const userId = profile?.user_id;
  // Read only where the switch can matter: somebody handling what they started themselves.
  const own = isOwnApplication(record, userId) && !isErased(record);
  const [verification, applications] = await Promise.all([
    switchForOwn(own && record.status === 'SUBMITTED', 'identity_verification', holder),
    switchForOwn(own && DECIDED.includes(record.status), 'member_applications', holder),
  ]);
  const switches = { verification, applications };
  const verifies = canVerify(record, userId, holder, switches);
  const numbers = verifies ? await load(getMemberIdentifiers(memberId)) : null;
  const checked = numbers?.ok === true && !numbers.value.identifiers.some(needsCheck);
  const decisions = applicationActs(record, userId, holder, switches);
  const feeRead = decisions.includes('admit') ? await load(getAdmissionFee(memberId)) : null;
  // A fee that can't be read doesn't stop anybody: the platform judges it again.
  const fee = feeRead?.ok ? feeRead.value : null;
  const blocked = fee && admissionBlock(fee);
  const acts: ApplicationAct[] = [
    ...(complete ? (['submit'] as const) : []),
    ...(checked ? (['complete-checks'] as const) : []),
    ...decisions.filter((act) => act !== 'admit' || blocked === null),
  ];
  const base = `/members/${memberId}`;
  const next = section?.href
    ? { id: section.id, label: sectionAction(section).full, href: section.href }
    : verifies
      ? { id: 'check', label: 'Check identity numbers', href: `${base}/identity` }
      : undefined;
  const records = recordsDataRequests(holder) && !isErased(record);
  const contextOrganisationId =
    selected.kind === 'resolved' ? selected.context.organization.id : undefined;
  // Both are for members, never for applicants. A failed read shows on the tab.
  const admitted = record.admittedOn !== null;
  const [latest, latestStatus, latestExit] = await Promise.all([
    admitted ? load(getLatestReview(memberId)) : null,
    // Read only where one waits, or where the platform doesn't say whether one does.
    admitted
      ? record.pendingStatusRequestId === null
        ? NOTHING
        : load(getLatestStatusRequest(memberId))
      : null,
    record.status === 'EXITING' && record.openExitId !== null
      ? load(getLatestExit(memberId))
      : null,
  ]);
  const review = latest?.ok ? latest.value : null;
  const statusRequest = latestStatus?.ok ? latestStatus.value : null;
  const ask =
    latestStatus?.ok && !isErased(record) ? statusAsk(record, statusRequest, holder) : null;
  const ownRequest = statusRequest?.status === 'PENDING' && statusRequest.requestedBy === userId;
  const ownReview = review?.status === 'PENDING_APPROVAL' && review.submittedBy === userId;
  const [secondPerson, reviewSwitch, readiness] = await Promise.all([
    switchForOwn(ownRequest, 'member_status', holder),
    switchForOwn(ownReview, 'kyc_reviews', holder),
    review && isOpenReview(review) ? load(getReviewReadiness(memberId)) : null,
  ]);
  const exit = latestExit?.ok && latestExit.value?.status === 'REQUESTED' ? latestExit.value : null;
  const exitSwitch = exit ? await readExitSwitch(exit, userId, holder) : 'on';
  const recordHref =
    latestStatus?.ok && recordsExits(record, statusRequest?.status === 'PENDING', holder)
      ? newExitHref(memberId)
      : undefined;
  const dataRequest = records
    ? [
        {
          id: 'data-request',
          label: 'Record a data request',
          href: `${base}/data-requests/new`,
        },
      ]
    : [];
  const links = [
    ...(recordHref ? [{ id: 'exit', label: 'Record an exit', href: recordHref }] : []),
    ...dataRequest,
  ];
  const individual = isIndividual(record.memberType);
  const kin = hasNextOfKin(record.memberType)
    ? null
    : await load(getMemberRelatedParties(memberId));
  const bar = (next !== undefined || acts.length > 0 || links.length > 0 || ask !== null) && (
    <MemberActionsBar
      member={{
        id: memberId,
        rowVersion: record.rowVersion,
        displayName: record.displayName,
      }}
      acts={acts}
      next={next}
      statusAsk={ask}
      links={links}
      admission={{ fee: feeSentence(fee), warning: fee && feeWarning(fee) }}
      contextOrganisationId={contextOrganisationId}
    />
  );
  const header = {
    member: { id: memberId, rowVersion: record.rowVersion, displayName: record.displayName },
    links,
    contextOrganisationId,
  };
  // Each takes the header on its own tab: the open review, the status change that waits, and the exit.
  const reviewed = review ? (
    <KycHeader
      {...header}
      review={{ id: review.id, rowVersion: review.rowVersion }}
      acts={kycActs(
        review,
        record,
        userId,
        holder,
        reviewSwitch,
        readiness?.ok ? readiness.value : null,
      )}
      statusAsk={ask}
    >
      {bar}
    </KycHeader>
  ) : (
    bar
  );
  const actions = admitted ? (
    <ExitHeader
      {...header}
      links={dataRequest}
      statusAsk={ask}
      exit={
        exit && {
          id: exit.id,
          kind: exit.kind,
          rowVersion: exit.rowVersion,
          daysRemaining: exit.daysRemaining,
          previousStatus: exit.previousStatus,
        }
      }
      acts={exit ? exitActs(exit, record, userId, holder, exitSwitch) : []}
      recordHref={recordHref}
    >
      <StatusHeader
        {...header}
        request={
          statusRequest && {
            id: statusRequest.id,
            kind: statusRequest.kind,
            rowVersion: statusRequest.rowVersion,
          }
        }
        acts={statusRequest ? statusActs(statusRequest, record, userId, holder, secondPerson) : []}
        ask={ask}
      >
        {reviewed}
      </StatusHeader>
    </ExitHeader>
  ) : (
    reviewed
  );
  return (
    <>
      <RecordHero
        back={recordBack(record.status)}
        avatar={
          individual
            ? { kind: 'person', name: record.displayName }
            : { kind: 'icon', icon: <GroupsOutlinedIcon /> }
        }
        eyebrow="Members · Member record"
        title={record.displayName}
        subtitle={[record.memberNumber, memberTypeLabel(record.memberType), record.homeBranchName]
          .filter(Boolean)
          .join(' · ')}
        status={<StatusChip value={record.status} />}
        actions={actions}
        note={
          (block && DRAFT_NOTE[block]) ??
          blocked ??
          branchNote(record, userId, holder, switches) ??
          leavingNote(exit) ??
          waitingStatusNote(statusRequest) ??
          (record.pendingChangeId === null ? undefined : PENDING_CHANGE)
        }
      />
      <RecordTabs
        label="Member record sections"
        tabs={[
          { href: base, label: 'Overview' },
          {
            label: 'Profile',
            sections: [
              { href: `${base}/addresses`, label: 'Addresses' },
              { href: `${base}/identity`, label: 'Identity and contacts' },
              // Only a person has an employer, and signs for themselves.
              individual
                ? { href: `${base}/employment`, label: 'Employment' }
                : { href: `${base}/signatories`, label: 'Signatories' },
              ...(showsRelatedParties(kin)
                ? [{ href: `${base}/related-parties`, label: 'Next of kin and nominees' }]
                : []),
              ...(individual ? [{ href: `${base}/signs-for`, label: 'Signs for' }] : []),
            ],
          },
          {
            label: 'KYC',
            sections: [
              { href: `${base}/documents`, label: 'Documents' },
              // Reviews and changes are a member's, never an applicant's.
              ...(admitted ? [{ href: kycReviewsHref(memberId), label: 'KYC reviews' }] : []),
              { href: `${base}/consents`, label: 'Consent' },
            ],
          },
          ...(admitted && viewsShareAccounts(holder)
            ? [{ href: memberSharesPath(memberId), label: 'Shares' }]
            : []),
          ...(admitted && accountFamilies(holder).length > 0
            ? [{ href: memberDepositsPath(memberId), label: 'Deposits' }]
            : []),
          ...(admitted && viewsLoans(holder)
            ? [{ href: memberLoansPath(memberId), label: 'Loans' }]
            : []),
          // An applicant's too: their entrance fee is held until they are admitted.
          ...(viewsReceipts(holder) || (admitted && viewsPayouts(holder))
            ? [{ href: memberPaymentsPath(memberId), label: 'Payments' }]
            : []),
          ...(admitted
            ? [
                {
                  label: 'Changes',
                  waiting: [
                    record.pendingChangeId !== null,
                    statusRequest?.status === 'PENDING',
                    exit !== null,
                  ].filter(Boolean).length,
                  sections: [
                    { href: `${base}/changes`, label: 'Details' },
                    { href: statusChangesHref(memberId), label: 'Status changes' },
                    { href: exitsHref(memberId), label: 'Exits' },
                  ],
                },
              ]
            : []),
          { href: `${base}/history`, label: 'History' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
