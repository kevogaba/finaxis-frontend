import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import {
  hasOffer,
  offerPath,
  payLabel,
  payOutPath,
  paysAt,
  recordsSigning,
  signPath,
  startsAt,
} from '@/modules/lending/agreements/agreement-rules';
import { payoutsOfApplication } from '@/modules/lending/agreements/agreement-service';
import {
  applicationActs,
  applicationNote,
  applicationPath,
  APPLICATIONS_PATH,
  checksPath,
  decidePath,
  papersPath,
  requestPath,
  seesFinances,
} from '@/modules/lending/applications/application-rules';
import { getApplication } from '@/modules/lending/applications/application-service';
import { STAGE_WORDS, stageToDecide } from '@/modules/lending/applications/decision-rules';
import { ApplicationActsBar } from '@/modules/lending/applications/components/application-acts-bar';
import { ApplicationChip } from '@/modules/lending/applications/components/application-table';
import { startPath } from '@/modules/lending/changes/change-rules';
import { viewsLoans } from '@/modules/lending/loans/loan-rules';
import { readMembers } from '@/modules/members/data-requests/request-service';

/** Never whose application: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Loan application' };

interface ApplicationLayoutProps {
  children: ReactNode;
  params: Promise<{ applicationId: string }>;
}

/** One application: whose it is, where it is and what the reader can do with it. */
export default async function ApplicationLayout({ children, params }: ApplicationLayoutProps) {
  const { applicationId } = await params;
  if (!UUID_PATTERN.test(applicationId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const eyebrow = 'Loans · Application';
  if (!viewsLoans(holder)) {
    return <RecordProblemPage eyebrow={eyebrow} title="Application" problem={null} />;
  }
  const read = await load(getApplication(applicationId));
  if (!read.ok) {
    return (
      <RecordProblemPage
        eyebrow={eyebrow}
        title="Application"
        problem={read.problem}
        description="You don't have access to this application."
      />
    );
  }
  const { application } = read.value;
  const userId = selected.profile.user_id;
  const [members, branches] = await Promise.all([
    readMembers([application.memberId], holder),
    resolveBranchNames([application.branchId], selected.profile),
  ]);
  const acts = applicationActs(application, userId, holder);
  const stage = stageToDecide(read.value, userId, holder);
  const pay = paysAt(application, holder)
    ? payLabel(
        application,
        application.status === 'DISBURSED' ? await payoutsOfApplication(application.id) : [],
      )
    : null;
  const next = stage
    ? { label: STAGE_WORDS[stage.type].open, href: decidePath(application.id) }
    : recordsSigning(application, holder)
      ? { label: 'Record the signing', href: signPath(application.id) }
      : startsAt(application, holder)
        ? { label: 'Start the new payments', href: startPath(application.id) }
        : pay === null
          ? null
          : { label: pay, href: payOutPath(application.id) };
  return (
    <>
      <RecordHero
        back={{ href: APPLICATIONS_PATH, label: 'Back to applications' }}
        avatar={{ kind: 'icon', icon: <AssignmentOutlined /> }}
        eyebrow={eyebrow}
        title={`Application ${application.number}`}
        subtitle={[
          members.get(application.memberId)?.displayName ??
            `Member ${shortId(application.memberId)}`,
          application.productName,
          branches.get(application.branchId) ?? `Branch ${shortId(application.branchId)}`,
        ].join(' · ')}
        status={<ApplicationChip application={application} />}
        actions={
          next || acts.submit || acts.withdraw ? (
            <ApplicationActsBar
              applicationId={application.id}
              rowVersion={application.rowVersion}
              next={next}
              submit={acts.submit}
              withdraw={acts.withdraw}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={applicationNote(read.value)}
      />
      <RecordTabs
        label="Application sections"
        tabs={[
          { href: applicationPath(application.id), label: 'Progress' },
          { href: requestPath(application.id), label: 'Request' },
          // The checks say what the applicant earns, so they are for whoever may see that.
          ...(seesFinances(application, userId, holder)
            ? [{ href: checksPath(application.id), label: 'Checks' }]
            : []),
          ...(hasOffer(application) ? [{ href: offerPath(application.id), label: 'Offer' }] : []),
          { href: papersPath(application.id), label: 'Papers' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
