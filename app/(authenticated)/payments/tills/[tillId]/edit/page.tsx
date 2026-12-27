import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { EditTillForm } from '@/modules/payments/tills/components/till-forms';
import { managesTillsAt } from '@/modules/payments/tills/till-rules';
import { getTill } from '@/modules/payments/tills/till-service';

export const metadata: Metadata = { title: 'Edit till' };

const TITLE = 'Edit till';

interface EditTillPageProps {
  params: Promise<{ tillId: string }>;
}

export default async function EditTillPage({ params }: EditTillPageProps) {
  const { tillId } = await params;
  if (!UUID_PATTERN.test(tillId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getTill(tillId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section="Tills and cash" title={TITLE} problem={read.problem} />;
  }
  const till = read.value;
  if (!managesTillsAt(permissionHolder(selected.profile), till.branchId)) {
    return (
      <PaymentsProblem
        section="Tills and cash"
        title={TITLE}
        problem={null}
        description="Your role doesn't let you change this till."
      />
    );
  }
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${till.name}`}
        title={TITLE}
        description="These change at once. Its kind, branch and code never change."
      />
      {till.status === 'ACTIVE' ? (
        <SectionCard title="Settings">
          <EditTillForm till={till} contextOrganisationId={selected.context.organization.id} />
        </SectionCard>
      ) : (
        <Paper>
          <EmptyState
            title="This till is closed"
            description="A till that was closed for good can't be changed."
          />
        </Paper>
      )}
    </>
  );
}
