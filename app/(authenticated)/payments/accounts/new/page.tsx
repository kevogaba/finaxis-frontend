import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageHeader } from '@/components/shell/page-header';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { AccountWizard } from '@/modules/payments/accounts/components/account-wizard';
import { SettlementAccountProblem } from '@/modules/payments/accounts/components/settlement-account-problem';
import { proposesAccounts } from '@/modules/payments/accounts/settlement-account-rules';
import {
  accountLayoutChoices,
  branchChoices,
  mappingSetChoices,
} from '@/modules/payments/accounts/settlement-account-service';

export const metadata: Metadata = { title: 'New account' };

const TITLE = 'New account';

export default async function NewAccountPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!proposesAccounts(holder)) {
    return (
      <SettlementAccountProblem
        title={TITLE}
        problem={null}
        description="Your role doesn't let you add accounts."
      />
    );
  }
  const [currencyCode, branches, mappingSets, layouts] = await Promise.all([
    readFunctionalCurrency(holder, 'when needed'),
    branchChoices(),
    mappingSetChoices(holder),
    accountLayoutChoices(),
  ]);
  const missing =
    currencyCode === null
      ? {
          title: "The institution's currency couldn't be read",
          description:
            'The least and most to keep are amounts in it. Refresh the page, or ask an administrator who can see the settings.',
        }
      : mappingSets === null
        ? {
            title: "Mapping sets can't be read",
            description:
              'An account names the mapping set that says which ledger account its money is booked to. Ask your administrator for the permission to view mapping sets, or try again.',
          }
        : mappingSets.options.length === 0
          ? {
              title: 'No approved mapping set',
              description:
                'An account names the mapping set that says which ledger account its money is booked to. Accounting has to approve one first.',
            }
          : branches.options.length === 0
            ? {
                title: "Branches can't be read",
                description:
                  'An account belongs to a branch. Ask your administrator for the permission to view branches, or try again.',
              }
            : null;
  return (
    <>
      <PageHeader
        eyebrow="Payments · Bank accounts and floats"
        title={TITLE}
        description="Someone else approves an account before any money can be recorded on it."
      />
      {missing || currencyCode === null || mappingSets === null ? (
        <Paper>
          <EmptyState title={missing?.title ?? ''} description={missing?.description ?? ''} />
        </Paper>
      ) : (
        <AccountWizard
          currencyCode={currencyCode}
          branches={branches}
          mappingSets={mappingSets}
          layouts={layouts}
          contextOrganisationId={selected.context.organization.id}
        />
      )}
    </>
  );
}
