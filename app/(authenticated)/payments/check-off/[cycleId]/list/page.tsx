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
import { ListForm } from '@/modules/payments/check-off/components/list-form';
import { cycleActs, monthOf } from '@/modules/payments/check-off/cycle-rules';
import { getCycle } from '@/modules/payments/check-off/cycle-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { LAST_DAY } from '@/modules/payments/receipts/receive-form';
import { businessToday, employerNames } from '@/modules/payments/receipts/receipt-service';

export const metadata: Metadata = { title: 'Make the list' };

const TITLE = 'Make the list';
const SECTION = 'Check-off';

/** Makes the list of a month, or makes it again. */
export default async function MakeListPage({ params }: { params: Promise<{ cycleId: string }> }) {
  const { cycleId } = await params;
  if (!UUID_PATTERN.test(cycleId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const [cycle, today] = await Promise.all([load(getCycle(cycleId)), businessToday()]);
  if (!cycle.ok) {
    if (cycle.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title={TITLE} problem={cycle.problem} />;
  }
  const { employerId, period, layoutId, list } = cycle.value;
  const acts = cycleActs(cycle.value, today, holder);
  if (!acts.includes('make') && !acts.includes('remake')) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        description={
          today === LAST_DAY
            ? "The business date couldn't be read, so nobody can say whether this month is over. Reload the page to try again."
            : "The list of this month can't be made now, or your role doesn't let you make it."
        }
      />
    );
  }
  const [layouts, names] = await Promise.all([
    layoutChoices('CHECKOFF_SCHEDULE'),
    employerNames([employerId], holder),
  ]);
  const employer = names.get(employerId) ?? `Employer ${shortId(employerId)}`;
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={
          list === null
            ? `${employer}, ${monthOf(period)}.`
            : `${employer}, ${monthOf(period)}. The new list replaces the one you have, with what members owe today. If you already sent that one, send the new one too.`
        }
      />
      {layouts === null || layouts.options.length === 0 ? (
        <Paper>
          <EmptyState
            title={layouts === null ? "The layouts couldn't be read" : 'There is no layout for it'}
            description={
              layouts === null
                ? 'Reload the page to try again.'
                : 'Add one under Accounts and layouts, of the kind “Deduction lists we send to an employer”.'
            }
          />
        </Paper>
      ) : (
        <SectionCard title="The list">
          <ListForm
            cycleId={cycleId}
            layoutId={layoutId}
            layouts={layouts}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      )}
    </>
  );
}
