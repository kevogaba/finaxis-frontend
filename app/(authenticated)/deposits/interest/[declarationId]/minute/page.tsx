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
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { MinuteForm } from '@/modules/deposits/components/minute-form';
import { attachMinute } from '@/modules/deposits/interest/interest-actions';
import {
  declarationPath,
  preparesInterest,
  takesMinute,
} from '@/modules/deposits/interest/interest-rules';
import { getDeclaration } from '@/modules/deposits/interest/interest-service';

const TITLE = 'Minute of the general meeting';
const EYEBROW = 'Deposits and savings · Yearly interest';
export const metadata: Metadata = { title: TITLE };

/** Attaches the minute that shows the members agreed to the rate. */
export default async function MinutePage({
  params,
}: {
  params: Promise<{ declarationId: string }>;
}) {
  const { declarationId } = await params;
  if (!UUID_PATTERN.test(declarationId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const read = await load(getDeclaration(declarationId));
  if (!read.ok) {
    return <RecordProblemPage eyebrow={EYEBROW} title={TITLE} problem={read.problem} />;
  }
  const prepares = preparesInterest(permissionHolder(selected.profile));
  if (!prepares || !takesMinute(read.value)) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title={TITLE}
        problem={null}
        description={
          prepares
            ? 'The minute can’t be attached or changed any more.'
            : "Your role doesn't let you attach the minute."
        }
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title={TITLE}
        description="It shows that the members agreed to the rate. Nobody is paid without it."
      />
      <PageStack>
        {read.value.minuteAttached && (
          <Alert severity="warning">
            This takes the place of the file attached now, which is destroyed for good.
          </Alert>
        )}
        <SectionCard title="File">
          <MinuteForm
            attach={attachMinute}
            sent={{ declarationId }}
            cancelHref={declarationPath(declarationId)}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
