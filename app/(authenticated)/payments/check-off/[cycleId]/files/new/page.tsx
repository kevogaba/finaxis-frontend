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
import { shortId } from '@/lib/format';
import { layoutChoices } from '@/modules/payments/accounts/settlement-account-service';
import { RemittanceImportForm } from '@/modules/payments/check-off/components/remittance-import-form';
import { monthOf } from '@/modules/payments/check-off/cycle-rules';
import { getCycle } from '@/modules/payments/check-off/cycle-service';
import { importsRemittances } from '@/modules/payments/check-off/remittance-rules';
import { latestRemittances } from '@/modules/payments/check-off/remittance-service';
import { viewsCheckOff } from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { employerNames } from '@/modules/payments/receipts/receipt-service';

export const metadata: Metadata = { title: 'Import what they deducted' };

const TITLE = 'Import what they deducted';
const SECTION = 'Check-off';

/** The file an employer sent back for a month. */
export default async function ImportRemittancePage({
  params,
}: {
  params: Promise<{ cycleId: string }>;
}) {
  const { cycleId } = await params;
  if (!UUID_PATTERN.test(cycleId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsCheckOff(holder)) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={null} />;
  }
  const [cycle, files] = await Promise.all([
    load(getCycle(cycleId)),
    load(latestRemittances(cycleId)),
  ]);
  if (!cycle.ok) {
    if (cycle.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title={TITLE} problem={cycle.problem} />;
  }
  if (!files.ok) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={files.problem} />;
  }
  if (!importsRemittances(cycle.value, files.value.items[0], holder)) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        description="This month takes no file now: it has no list, another file isn't finished, or it is closed. Or your role doesn't let you import one."
      />
    );
  }
  const { employerId, period } = cycle.value;
  const [layouts, names] = await Promise.all([
    layoutChoices('CHECKOFF_REMITTANCE'),
    employerNames([employerId], holder),
  ]);
  const employer = names.get(employerId) ?? `Employer ${shortId(employerId)}`;
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={`${employer}, ${monthOf(period)}. Each person in their file is compared with the list we sent. Nobody is credited yet.`}
      />
      {layouts === null || layouts.options.length === 0 ? (
        <Paper>
          <EmptyState
            title={layouts === null ? "The layouts couldn't be read" : 'There is no layout for it'}
            description={
              layouts === null
                ? 'Reload the page to try again.'
                : 'Add one under Accounts and layouts, of the kind “What an employer deducted”.'
            }
          />
        </Paper>
      ) : (
        <SectionCard title="Their file">
          <RemittanceImportForm
            cycleId={cycleId}
            layouts={layouts}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      )}
    </>
  );
}
