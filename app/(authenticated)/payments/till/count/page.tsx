import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { SectionCard } from '@/components/data-display/section-card';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { compareAmounts } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { CountTillForm } from '@/modules/payments/my-till/components/count-till-form';
import { branchRefusal } from '@/modules/payments/my-till/my-till-rules';
import { getMyTill } from '@/modules/payments/my-till/my-till-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { operatesTills } from '@/modules/payments/payments-permissions';

export const metadata: Metadata = { title: 'Count and close' };

const TITLE = 'Count and close';
const SECTION = 'My till';

/** The holder's count of their till, the first step to closing it. */
export default async function CountTillPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const refuse = (description: string, heading?: string) => (
    <PaymentsProblem
      section={SECTION}
      title={TITLE}
      problem={null}
      heading={heading}
      description={description}
    />
  );
  const holder = permissionHolder(selected.profile);
  if (!operatesTills(holder)) {
    return refuse("Your role doesn't let you hold a till.");
  }
  const mine = await load(getMyTill());
  if (!mine.ok) return <PaymentsProblem section={SECTION} title={TITLE} problem={mine.problem} />;
  const { held, denominations } = mine.value;
  if (held?.session.status !== 'OPEN') {
    return refuse(
      held?.session.status === 'BALANCING'
        ? 'You counted this till already. Choose Count again under My till to change it.'
        : 'You have no till open.',
      'There is no cash to count now',
    );
  }
  const { till, session } = held;
  const branchName = (await getBranchIndex()).get(till.branchId)?.name ?? 'its branch';
  const elsewhere = branchRefusal(holder, till, branchName);
  if (elsewhere !== null) return refuse(elsewhere);
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={`${till.name}. It takes no more cash once you save the count.`}
      />
      <PageStack>
        {denominations.length === 0 && (
          <Alert severity="info" role="note">
            Your institution hasn’t listed its notes and coins, so only the total is asked for. An
            administrator can add them under Settings.
          </Alert>
        )}
        <SectionCard title="Count the cash">
          <CountTillForm
            sessionId={session.id}
            currencyCode={till.currencyCode}
            expected={till.cashBalance}
            denominations={[...denominations].sort((a, b) => compareAmounts(b, a))}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
