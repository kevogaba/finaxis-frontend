import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import CurrencyExchangeOutlined from '@mui/icons-material/CurrencyExchangeOutlined';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import type { HeaderAction } from '@/components/data-display/header-actions';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { uuidSchema } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import { ExchangeRateStatusChip } from '@/modules/accounting/exchange-rates/components/exchange-rate-status-chip';
import { RateDecisionActions } from '@/modules/accounting/exchange-rates/components/rate-decision-actions';
import {
  approveRateDescription,
  canProposeRates,
  canReadRates,
  personLabel,
  proposeCorrectionHref,
  openRateDecisions,
  RATES_PATH,
  ratesForDayHref,
  revokeRateDescription,
  rateText,
  rateTitle,
} from '@/modules/accounting/exchange-rates/rate-rules';
import { findRateInForce, getExchangeRate } from '@/modules/accounting/exchange-rates/rate-service';
import { EXCHANGE_RATE_TYPES, labelFor } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Exchange rate' };

const STATUS_TEXT: Readonly<Partial<Record<string, string>>> = {
  APPROVED: 'This is the rate in force. An approved correction for the same day replaces it.',
  SUPERSEDED: 'A later approved correction replaced this rate, so it is no longer used.',
  REVOKED: 'This rate was revoked, so it is no longer used.',
};

interface ExchangeRatePageProps {
  params: Promise<{ rateId: string }>;
}

/** One exchange rate, who proposed and decided it, and the decisions the caller may take. */
export default async function ExchangeRatePage({ params }: ExchangeRatePageProps) {
  const { rateId } = await params;
  if (!uuidSchema.safeParse(rateId).success) notFound();
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const plainHeader = <PageHeader eyebrow="Accounting · Exchange rates" title="Exchange rate" />;
  if (profile === undefined || !canReadRates(holder)) {
    return (
      <>
        {plainHeader}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [result, timeZone] = await Promise.all([
    load(getExchangeRate(rateId)),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    if (result.problem.code === 'accounting.exchange_rate_not_found') notFound();
    return (
      <>
        {plainHeader}
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  const rate = result.value;
  const callerId = profile.user_id;
  const { open, note } = openRateDecisions(rate, callerId, holder);
  const [names, inForce] = await Promise.all([
    resolveUserNames([rate.proposedBy, rate.decidedBy, rate.revokedBy].filter((id) => id !== null)),
    // Read only for someone who can approve: it words the approval.
    open.includes('approve') ? findRateInForce(rate) : { known: false as const },
  ]);
  const actedBy = (userId: string, at: string | null) => {
    const who = personLabel(userId, callerId, names);
    if (at === null) return who;
    const when = formatInstant(at, timeZone);
    return `${who}, ${when.date} at ${when.time}`;
  };

  const items: DescriptionItem[] = [
    { label: 'Rate', value: rateText(rate) },
    { label: 'Type', value: labelFor(EXCHANGE_RATE_TYPES, rate.rateType) },
    { label: 'Date', value: formatBusinessDate(rate.rateDate, 'short') },
    { label: 'Proposed by', value: actedBy(rate.proposedBy, rate.proposedAt) },
    ...(rate.decidedBy === null
      ? []
      : [
          {
            // A superseded or revoked rate keeps the decision that approved it.
            label:
              rate.status === 'REJECTED'
                ? 'Rejected by'
                : rate.status === 'WITHDRAWN'
                  ? 'Withdrawn by'
                  : 'Approved by',
            value: actedBy(rate.decidedBy, rate.decidedAt),
          },
        ]),
    ...(rate.decisionReason === null
      ? []
      : [{ label: 'Reason for rejecting', value: rate.decisionReason }]),
    ...(rate.supersededByRateId === null
      ? []
      : [
          {
            label: 'Replaced by',
            value: (
              <Link component={NextLink} href={`${RATES_PATH}/${rate.supersededByRateId}`}>
                The correction
              </Link>
            ),
          },
        ]),
    ...(rate.revokedBy === null
      ? []
      : [
          { label: 'Revoked by', value: actedBy(rate.revokedBy, rate.revokedAt) },
          { label: 'Reason for revoking', value: rate.revocationReason ?? '' },
        ]),
  ];

  const statusText = STATUS_TEXT[rate.status];

  const links: HeaderAction[] =
    rate.status === 'APPROVED' && canProposeRates(holder)
      ? [{ id: 'correct', label: 'Propose a correction', href: proposeCorrectionHref(rate) }]
      : [];

  return (
    <>
      <RecordHero
        back={{ href: RATES_PATH, label: 'Back to exchange rates' }}
        avatar={{ kind: 'icon', icon: <CurrencyExchangeOutlined /> }}
        eyebrow="Accounting · Exchange rate"
        title={rateTitle(rate)}
        subtitle={rateText(rate)}
        status={<ExchangeRateStatusChip status={rate.status} />}
        actions={
          open.length > 0 || links.length > 0 ? (
            <RateDecisionActions
              rateId={rate.id}
              subject={rateTitle(rate)}
              decisions={open}
              links={links}
              approveDescription={approveRateDescription(rate, inForce)}
              revokeDescription={revokeRateDescription(rate)}
              contextOrganisationId={
                selected.kind === 'resolved' ? selected.context.organization.id : undefined
              }
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        <SectionCard
          title="Details"
          description={statusText}
          actions={
            <Button component={NextLink} href={ratesForDayHref(rate)} size="small">
              All rates for this day
            </Button>
          }
        >
          <DescriptionList items={items} />
        </SectionCard>
      </PageStack>
    </>
  );
}
