import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { toSearchParams } from '@/lib/api/query-string';
import { ProposeThresholdForm } from '@/modules/accounting/balance-watch/components/propose-threshold-form';
import {
  canProposeThresholds,
  THRESHOLDS_PATH,
} from '@/modules/accounting/balance-watch/threshold-rules';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { BALANCE_WATCH_KINDS } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Propose a balance watch threshold' };

interface ProposeThresholdPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Propose a threshold (`balance_watch_threshold.propose`). `?kind=` starts on one kind. */
export default async function ProposeThresholdPage({ searchParams }: ProposeThresholdPageProps) {
  const kind = toSearchParams(await searchParams).get('kind');
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const allowed = canProposeThresholds(holder);
  return (
    <>
      <PageHeader
        eyebrow="Accounting · Balance watch"
        title="Propose a balance watch threshold"
        description="A different person approves it. It then replaces the one in force for the same kind."
      />
      <Paper>
        {allowed ? (
          <ProposeThresholdForm
            functionalCurrency={await readFunctionalCurrency(holder, null)}
            initialKind={BALANCE_WATCH_KINDS.find((entry) => entry.value === kind)?.value ?? null}
            contextOrganisationId={resolved?.context.organization.id}
            cancelHref={THRESHOLDS_PATH}
          />
        ) : (
          <ForbiddenState />
        )}
      </Paper>
    </>
  );
}
