import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder, type PermissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { PolicyForm } from '@/modules/lending/policies/components/policy-form';
import { policyDefaults } from '@/modules/lending/policies/policy-schemas';
import { proposesPolicies } from '@/modules/lending/policies/policy-rules';
import {
  getCurrentPolicies,
  getPolicy,
  listPolicies,
} from '@/modules/lending/policies/policy-service';

export const metadata: Metadata = { title: 'Propose approval rules' };

const EYEBROW = 'Loans · Approval rules';

/** From the settings or the chart, else from rules already written. */
async function institutionCurrency(holder: PermissionHolder): Promise<string | null> {
  const currency = await readFunctionalCurrency(holder, 'when needed');
  if (currency !== null) return currency;
  const policies = await load(listPolicies({ page: 0, size: 1 }));
  return policies.ok ? (policies.value.items[0]?.currencyCode ?? null) : null;
}

interface NewPolicyPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The first version of new rules, or with `from` the next version of some, written from it. */
export default async function NewPolicyPage({ searchParams }: NewPolicyPageProps) {
  const from = toSearchParams(await searchParams).get('from');
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!proposesPolicies(holder)) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title="New approval rules"
        problem={null}
        description="Your role doesn't let you propose approval rules."
      />
    );
  }
  const follows = from === null ? null : await load(getPolicy(from));
  if (follows !== null && !follows.ok) {
    return <RecordProblemPage eyebrow={EYEBROW} title="Approval rules" problem={follows.problem} />;
  }
  const asked = follows?.value ?? null;
  const [current, currencyCode] = await Promise.all([
    asked === null ? null : load(getCurrentPolicies(asked.code, holder)),
    asked?.currencyCode ?? institutionCurrency(holder),
  ]);
  if (current !== null && !current.ok) {
    return <RecordProblemPage eyebrow={EYEBROW} title="Approval rules" problem={current.problem} />;
  }
  // An old link may name a version that another has replaced since: the next follows the last one.
  const policy = current?.value.approved ?? asked;
  if (currencyCode === null) {
    return (
      <RecordProblemPage
        eyebrow={EYEBROW}
        title="New approval rules"
        problem={null}
        description="Your role doesn't let you read the institution's currency. Ask for a role that views its settings or its chart of accounts."
      />
    );
  }
  const pending = current?.value.pending ?? null;
  return (
    <>
      <PageHeader
        eyebrow={policy === null ? EYEBROW : `Loans · ${policy.name}`}
        title={policy === null ? 'New approval rules' : 'Propose a new version'}
        description="Someone else approves these rules before they apply. Applications already submitted keep the stages they were given."
      />
      {pending === null ? (
        <PolicyForm
          defaults={policyDefaults(policy)}
          currencyCode={currencyCode}
          followsId={policy?.id ?? null}
          contextOrganisationId={selected.context.organization.id}
        />
      ) : (
        <Paper>
          <EmptyState
            title="Another version is waiting"
            description={`Version ${pending.versionNumber} must be decided or withdrawn before you propose other rules.`}
          />
        </Paper>
      )}
    </>
  );
}
