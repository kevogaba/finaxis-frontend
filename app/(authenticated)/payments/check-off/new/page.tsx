import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { registeredEmployerOptions } from '@/modules/members/employers/employer-service';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { layoutChoices } from '@/modules/payments/accounts/settlement-account-service';
import { MonthForm } from '@/modules/payments/check-off/components/month-form';
import { openableMonths, startsMonths } from '@/modules/payments/check-off/cycle-rules';
import { PaymentsProblem } from '@/modules/payments/payments-problem';

export const metadata: Metadata = { title: 'Start a month' };

const TITLE = 'Start a month';
const SECTION = 'Check-off';

/** Which employer, which month, and the layout of the list it is sent. */
export default async function StartMonthPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  if (!startsMonths(permissionHolder(selected.profile))) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        description="Your role doesn't let you start a month with an employer."
      />
    );
  }
  const [employers, date, layouts] = await Promise.all([
    load(registeredEmployerOptions()),
    load(getBusinessDate()),
    layoutChoices('CHECKOFF_SCHEDULE'),
  ]);
  if (!employers.ok || !date.ok || layouts === null) {
    const problem = !employers.ok ? employers.problem : date.ok ? null : date.problem;
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={
          problem ?? {
            title: "The layouts couldn't be read",
            message: 'Reload the page to try again.',
            code: null,
            requestId: null,
          }
        }
      />
    );
  }
  const missing =
    employers.value.options.length === 0
      ? 'There is no active employer. Employers are registered under Members.'
      : layouts.options.length === 0
        ? 'There is no layout for the list yet. Add one under Accounts and layouts, of the kind “Deduction lists we send to an employer”.'
        : null;
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description="The list says what each member who works there should pay in the month. You check it, then send it to the employer."
      />
      {missing === null ? (
        <SectionCard title="The month">
          <MonthForm
            employers={employers.value}
            months={openableMonths(fromWireDate(date.value.date))}
            layouts={layouts}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      ) : (
        <Paper>
          <EmptyState title="A month can't be started yet" description={missing} />
        </Paper>
      )}
    </>
  );
}
