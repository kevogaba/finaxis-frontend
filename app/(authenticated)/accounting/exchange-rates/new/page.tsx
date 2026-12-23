import type { Metadata } from 'next';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { fromWireDate, isoTodayIn } from '@/lib/accounting/wire-date';
import { ProposeRatesForm } from '@/modules/accounting/exchange-rates/components/propose-rates-form';
import { parseRatesQuery } from '@/modules/accounting/exchange-rates/rate-query';
import { canProposeRates, RATES_PATH } from '@/modules/accounting/exchange-rates/rate-rules';
import { functionalCurrencyForRates } from '@/modules/accounting/exchange-rates/rate-service';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'Propose exchange rates' };

interface ProposeRatesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Propose one or more rates (`exchange_rate.propose`). A correction's link fills in the first row. */
export default async function ProposeRatesPage({ searchParams }: ProposeRatesPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const header = (
    <PageHeader
      eyebrow="Accounting · Exchange rates"
      title="Propose exchange rates"
      description="A different person approves each rate before it is used. If a day already has an approved rate, the new one replaces it once approved."
    />
  );
  if (!canProposeRates(holder)) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [functionalCurrency, businessDate, timeZone] = await Promise.all([
    functionalCurrencyForRates(holder),
    canTenantWide(holder, 'business_date.view') ? load(getBusinessDate()) : null,
    getOrganisationTimeZone(),
  ]);
  const knownBusinessDate = businessDate?.ok ? businessDate.value.date : null;
  // The same parsing as the list's filters, so a bad value in the link is dropped.
  const prefill = parseRatesQuery(
    new URLSearchParams({
      currency: params.get('currency') ?? '',
      type: params.get('type') ?? '',
      from: params.get('date') ?? '',
    }),
  );

  return (
    <>
      {header}
      <Paper>
        <ProposeRatesForm
          functionalCurrency={functionalCurrency}
          today={
            knownBusinessDate === null ? isoTodayIn(timeZone) : fromWireDate(knownBusinessDate)
          }
          todayIsBusinessDate={knownBusinessDate !== null}
          initial={{
            ...(prefill.currency === null ? {} : { currencyCode: prefill.currency }),
            ...(prefill.type === null ? {} : { rateType: prefill.type }),
            ...(prefill.from === null ? {} : { rateDate: prefill.from }),
          }}
          contextOrganisationId={resolved?.context.organization.id}
          cancelHref={RATES_PATH}
        />
      </Paper>
    </>
  );
}
