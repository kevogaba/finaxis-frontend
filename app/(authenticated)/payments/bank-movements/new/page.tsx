import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { getBranchIndex } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import { MovementForm } from '@/modules/payments/movements/components/movement-form';
import { asksMovements } from '@/modules/payments/movements/movement-rules';
import { endChoices } from '@/modules/payments/movements/movement-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { LAST_DAY } from '@/modules/payments/receipts/receive-form';
import { businessToday } from '@/modules/payments/receipts/receipt-service';

export const metadata: Metadata = { title: 'Move money' };

const TITLE = 'Move money';
const SECTION = 'Tills and cash';

/** Asks to move money between a vault, a bank account and a float. */
export default async function NewMovementPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!asksMovements(holder)) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        description="Your role doesn't let you move money between vaults, bank accounts and floats."
      />
    );
  }
  const branches = await getBranchIndex();
  const [today, choices] = await Promise.all([
    businessToday(),
    endChoices(holder, (id) => branches.get(id)?.name ?? `Branch ${shortId(id)}`),
  ]);
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description="Asked by one person, approved by another, sent, then confirmed when it arrives."
      />
      {choices === null ? (
        <Paper>
          <ErrorState
            problem={{
              title: "The vaults and accounts couldn't be read",
              message: 'Reload the page to try again.',
              code: null,
              requestId: null,
            }}
          />
        </Paper>
      ) : choices.from.length === 0 || choices.to.length < 2 ? (
        <Paper>
          <EmptyState
            title="There is nothing to move money between"
            description="It takes a bank account or float in use, and another one or a vault. Add them first."
          />
        </Paper>
      ) : (
        <PageStack>
          <SectionCard title="The money">
            <MovementForm
              choices={choices}
              today={today === LAST_DAY ? undefined : today}
              contextOrganisationId={selected.context.organization.id}
            />
          </SectionCard>
          <SectionCard title="What happens next">
            <Typography component="ol" sx={{ m: 0, px: 9, py: 4.5, display: 'grid', gap: 2 }}>
              <li>Somebody else approves it, up to the amount they may approve.</li>
              <li>
                Once it has left, it is recorded as sent. Whoever holds the vault does that for its
                cash.
              </li>
              <li>
                Cash is counted into a vault. A bank account or float needs a line of its statement
                that shows the money.
              </li>
            </Typography>
          </SectionCard>
        </PageStack>
      )}
    </>
  );
}
