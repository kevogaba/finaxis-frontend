import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import CurrencyExchangeOutlined from '@mui/icons-material/CurrencyExchangeOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { toQueryString } from '@/lib/api/query-string';
import { uuidSchema } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import { ToleranceStatusChip } from '@/modules/accounting/exchange-rates/components/exchange-rate-status-chip';
import { ToleranceDecisionActions } from '@/modules/accounting/exchange-rates/components/tolerance-decision-actions';
import { canReadRates, personLabel } from '@/modules/accounting/exchange-rates/rate-rules';
import {
  ageText,
  approveToleranceDescription,
  bandText,
  canProposeTolerances,
  retireToleranceDescription,
  toleranceDecisionOffers,
  TOLERANCES_PATH,
  toleranceTitle,
} from '@/modules/accounting/exchange-rates/tolerance-rules';
import {
  getTolerance,
  readApprovedTolerances,
} from '@/modules/accounting/exchange-rates/tolerance-service';

export const metadata: Metadata = { title: 'Exchange rate tolerance' };

interface TolerancePageProps {
  params: Promise<{ toleranceId: string }>;
}

/** One tolerance, who acted on it, and the decisions the caller may take. */
export default async function TolerancePage({ params }: TolerancePageProps) {
  const { toleranceId } = await params;
  if (!uuidSchema.safeParse(toleranceId).success) notFound();
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const plainHeader = (
    <PageHeader eyebrow="Accounting · Exchange rates" title="Exchange rate tolerance" />
  );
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

  const [result, approved, timeZone] = await Promise.all([
    load(getTolerance(toleranceId)),
    readApprovedTolerances(),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    if (result.problem.code === 'accounting.exchange_rate_tolerance_not_found') notFound();
    return (
      <>
        {plainHeader}
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  const tolerance = result.value;
  const callerId = profile.user_id;
  const offers = toleranceDecisionOffers(tolerance, approved, callerId, holder);
  const names = await resolveUserNames(
    [tolerance.proposedBy, tolerance.decidedBy, tolerance.retiredBy].filter((id) => id !== null),
  );
  const actedBy = (userId: string, at: string | null) => {
    const who = personLabel(userId, callerId, names);
    if (at === null) return who;
    const when = formatInstant(at, timeZone);
    return `${who}, ${when.date} at ${when.time}`;
  };

  const items: DescriptionItem[] = [
    { label: 'Applies to', value: tolerance.currencyCode ?? 'Every foreign currency' },
    { label: 'Band', value: bandText(tolerance) },
    { label: 'Approved rate can be', value: ageText(tolerance) },
    { label: 'Proposed by', value: actedBy(tolerance.proposedBy, tolerance.proposedAt) },
    ...(tolerance.decidedBy === null
      ? []
      : [
          {
            // A retired tolerance keeps the decision that approved it.
            label:
              tolerance.status === 'REJECTED'
                ? 'Rejected by'
                : tolerance.status === 'WITHDRAWN'
                  ? 'Withdrawn by'
                  : 'Approved by',
            value: actedBy(tolerance.decidedBy, tolerance.decidedAt),
          },
        ]),
    ...(tolerance.decisionReason === null
      ? []
      : [{ label: 'Reason for rejecting', value: tolerance.decisionReason }]),
    ...(tolerance.retiredBy === null
      ? []
      : [{ label: 'Retired by', value: actedBy(tolerance.retiredBy, tolerance.retiredAt) }]),
  ];

  return (
    <>
      <RecordHero
        back={{ href: TOLERANCES_PATH, label: 'Back to tolerances' }}
        avatar={{ kind: 'icon', icon: <CurrencyExchangeOutlined /> }}
        eyebrow="Accounting · Exchange rate tolerance"
        title={toleranceTitle(tolerance)}
        subtitle={bandText(tolerance)}
        status={<ToleranceStatusChip status={tolerance.status} />}
        actions={
          tolerance.status === 'APPROVED' && canProposeTolerances(holder) ? (
            <Button
              component={NextLink}
              href={`${TOLERANCES_PATH}/new${toQueryString({
                currency: tolerance.currencyCode ?? undefined,
              })}`}
              variant="outlined"
            >
              Propose a replacement
            </Button>
          ) : undefined
        }
      />
      <Box sx={{ display: 'grid', gap: 4, mt: 4 }}>
        <SectionCard title="Details">
          <DescriptionList items={items} />
        </SectionCard>
        {offers.length > 0 && (
          <SectionCard
            title="Decide"
            description={
              tolerance.status === 'APPROVED'
                ? 'Anyone who can approve tolerances can retire it, except the person who approved it.'
                : "The person who proposed a tolerance can withdraw it. A different person approves or rejects it, and whoever approved the one in force can't approve its replacement."
            }
          >
            <ToleranceDecisionActions
              toleranceId={tolerance.id}
              offers={offers}
              approveDescription={approveToleranceDescription(tolerance, approved)}
              retireDescription={retireToleranceDescription(tolerance)}
              contextOrganisationId={
                selected.kind === 'resolved' ? selected.context.organization.id : undefined
              }
            />
          </SectionCard>
        )}
      </Box>
    </>
  );
}
