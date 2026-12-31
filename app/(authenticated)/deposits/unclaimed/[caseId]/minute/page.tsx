import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Alert from '@mui/material/Alert';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { MinuteForm } from '@/modules/deposits/components/minute-form';
import { attachCaseMinute } from '@/modules/deposits/unclaimed/unclaimed-actions';
import { casePath, takesCaseMinute } from '@/modules/deposits/unclaimed/unclaimed-rules';
import { getUnclaimedCase } from '@/modules/deposits/unclaimed/unclaimed-service';

const TITLE = 'Minute of the general meeting';
const EYEBROW = 'Deposits and savings · Unclaimed savings';
export const metadata: Metadata = { title: TITLE };

/** Attaches the minute that shows the members agreed to where the money goes. */
export default async function CaseMinutePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  if (!UUID_PATTERN.test(caseId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const read = await load(getUnclaimedCase(caseId));
  if (!read.ok) {
    return <DepositProblemPage eyebrow={EYEBROW} title={TITLE} problem={read.problem} />;
  }
  if (!takesCaseMinute(permissionHolder(selected.profile), read.value)) {
    return (
      <DepositProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description="The minute can’t be attached: it isn’t needed any more, or your role doesn’t let you."
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description="It shows that the members agreed to where the money goes. Nothing leaves the account without it."
      />
      <PageStack>
        {read.value.minuteAttached && (
          <Alert severity="warning">
            This takes the place of the file attached now, which is destroyed for good.
          </Alert>
        )}
        <SectionCard title="File">
          <MinuteForm
            attach={attachCaseMinute}
            sent={{ caseId }}
            cancelHref={casePath(caseId)}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
