import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { readToday } from '@/modules/payments/receipts/receipt-service';
import { StatementForm } from '@/modules/payments/statements/components/statement-form';
import { importsStatements } from '@/modules/payments/statements/statement-rules';
import { statementAccountChoices } from '@/modules/payments/statements/statement-service';

export const metadata: Metadata = { title: 'Import a statement' };

const TITLE = 'Import a statement';
const SECTION = 'Statements';

interface NewStatementPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The file a bank or a mobile money service gave: of which account, and for which days. */
export default async function NewStatementPage({ searchParams }: NewStatementPageProps) {
  const asked = toSearchParams(await searchParams).get('account') ?? '';
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  if (!importsStatements(permissionHolder(selected.profile))) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        description="Your role doesn't let you import statements."
      />
    );
  }
  const [accounts, today] = await Promise.all([load(statementAccountChoices()), readToday()]);
  if (!accounts.ok) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={accounts.problem} />;
  }
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description="Its lines are read first, then compared with what was recorded. A file with one bad line is not accepted at all."
      />
      {accounts.value.options.length === 0 ? (
        <Paper>
          <EmptyState
            title="No account to import for"
            description="An account needs a statement layout before its statements can be read. Both are set up under Accounts and layouts."
          />
        </Paper>
      ) : (
        <SectionCard title="The statement">
          <StatementForm
            accounts={accounts.value}
            accountId={asked}
            today={today.ok ? today.value : ''}
            contextOrganisationId={selected.context.organization.id}
          />
        </SectionCard>
      )}
    </>
  );
}
