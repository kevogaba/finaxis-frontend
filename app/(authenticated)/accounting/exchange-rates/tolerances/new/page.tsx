import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { toSearchParams } from '@/lib/api/query-string';
import { ProposeToleranceForm } from '@/modules/accounting/exchange-rates/components/propose-tolerance-form';
import { parseRatesQuery } from '@/modules/accounting/exchange-rates/rate-query';
import { functionalCurrencyForRates } from '@/modules/accounting/exchange-rates/rate-service';
import {
  canProposeTolerances,
  TOLERANCES_PATH,
} from '@/modules/accounting/exchange-rates/tolerance-rules';

export const metadata: Metadata = { title: 'Propose an exchange rate tolerance' };

interface ProposeTolerancePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Propose a tolerance (`exchange_rate_tolerance.propose`). `?currency=` starts on one currency. */
export default async function ProposeTolerancePage({ searchParams }: ProposeTolerancePageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Exchange rates"
      title="Propose an exchange rate tolerance"
      description="A different person approves it. It then replaces the one in force for the same currency, or the default."
    />
  );
  if (!canProposeTolerances(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }
  const functionalCurrency = await functionalCurrencyForRates(holder);
  return (
    <>
      {header}
      <Paper>
        <ProposeToleranceForm
          functionalCurrency={functionalCurrency}
          initialCurrency={
            // The rate list's own parsing, so a bad value in the link is dropped.
            parseRatesQuery(new URLSearchParams({ currency: params.get('currency') ?? '' }))
              .currency
          }
          contextOrganisationId={resolved?.context.organization.id}
          cancelHref={TOLERANCES_PATH}
        />
      </Paper>
    </>
  );
}
