import type { Metadata } from 'next';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { PageHeader } from '@/components/shell/page-header';
import { InsiderForm } from '@/modules/lending/insiders/components/insider-form';
import { findsStaff, proposesInsiders } from '@/modules/lending/insiders/insider-rules';

export const metadata: Metadata = { title: 'Add an insider' };

const EYEBROW = 'Loans · Insiders';

/** One person for the register of insiders, whom a second person approves. */
export default async function NewInsiderPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!proposesInsiders(holder)) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title="Add an insider"
        problem={null}
        description="Your role doesn't let you add to the register of insiders."
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={EYEBROW}
        title="Add an insider"
        description="A member who sits on the board or a committee, works for you, or is close to somebody who does. Someone else approves this entry."
      />
      <InsiderForm
        findsStaff={findsStaff(holder)}
        contextOrganisationId={selected.context.organization.id}
      />
    </>
  );
}
