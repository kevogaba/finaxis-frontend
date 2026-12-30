import type { Metadata } from 'next';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canActAtBranch, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { compareAmounts, trimTrailingZeros } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { getBranchIndex } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { getMyTill } from '@/modules/payments/my-till/my-till-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { CASH_TRANSFER_REQUEST, operatesTills } from '@/modules/payments/payments-permissions';
import { formatCash } from '@/modules/payments/tills/till-rules';
import { SendCashForm } from '@/modules/payments/transfers/components/send-cash-form';
import { destinationChoices } from '@/modules/payments/transfers/transfer-service';

export const metadata: Metadata = { title: 'Send cash' };

const TITLE = 'Send cash';
const SECTION = 'My till';

/** Asks to move cash out of the till the reader holds, to the vault or another till. */
export default async function SendCashPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const refuse = (description: string, heading?: string) => (
    <PaymentsProblem
      section={SECTION}
      title={TITLE}
      problem={null}
      heading={heading}
      description={description}
    />
  );
  const NOT_NOW = 'You can’t send cash now';
  if (!operatesTills(holder)) return refuse("Your role doesn't let you hold a till.");
  const mine = await load(getMyTill());
  if (!mine.ok) return <PaymentsProblem section={SECTION} title={TITLE} problem={mine.problem} />;
  const { held } = mine.value;
  if (!held || held.session.status === 'CLOSED') {
    return refuse('You hold no till now. Open one under My till first.', NOT_NOW);
  }
  const { till, session } = held;
  if (!canActAtBranch(holder, CASH_TRANSFER_REQUEST, till.branchId)) {
    return refuse("Your role doesn't let you send cash. Ask a supervisor.");
  }
  if (session.differenceStatus === 'PENDING') {
    return refuse('A supervisor has to decide on the difference of your till first.', NOT_NOW);
  }
  if (till.kind === 'VAULT' && session.status !== 'OPEN') {
    return refuse(
      'The vault was counted. Count it again under My till to send cash from it.',
      NOT_NOW,
    );
  }
  if (compareAmounts(till.cashBalance, '0') === 0)
    return refuse('Your till holds no cash.', NOT_NOW);
  const branches = await getBranchIndex();
  const destinations = await destinationChoices(
    till,
    (id) => branches.get(id)?.name ?? `Branch ${shortId(id)}`,
  );
  const holds = formatCash(till.cashBalance, till.currencyCode);
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description={`From ${till.name}, which holds ${holds}.`}
      />
      {destinations === null ? (
        <Paper>
          <ErrorState
            problem={{
              title: "The tills couldn't be read",
              message: 'Reload the page to try again.',
              code: null,
              requestId: null,
            }}
          />
        </Paper>
      ) : destinations.options.length === 0 ? (
        <Paper>
          <EmptyState
            title="There is nowhere to send it"
            description="Your institution has no other till or vault that you can view."
          />
        </Paper>
      ) : (
        <PageStack>
          <SectionCard title="The cash">
            <SendCashForm
              fromTillId={till.id}
              currencyCode={till.currencyCode}
              held={till.cashBalance}
              amount={session.status === 'BALANCING' ? trimTrailingZeros(till.cashBalance) : ''}
              destinations={destinations}
              contextOrganisationId={selected.context.organization.id}
            />
          </SectionCard>
          <SectionCard title="What happens next">
            <Typography component="ol" sx={{ m: 0, px: 9, py: 4.5, display: 'grid', gap: 2 }}>
              <li>A supervisor approves it, up to the amount they may approve.</li>
              <li>Whoever holds the other till counts the cash and receives it. Never you.</li>
              <li>Only then does it leave your till. Until that moment it is still yours.</li>
            </Typography>
          </SectionCard>
        </PageStack>
      )}
    </>
  );
}
