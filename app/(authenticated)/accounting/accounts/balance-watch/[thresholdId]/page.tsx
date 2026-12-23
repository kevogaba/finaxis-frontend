import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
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
import { uuidSchema } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import { ThresholdDecisionActions } from '@/modules/accounting/balance-watch/components/threshold-decision-actions';
import {
  approveThresholdDescription,
  canProposeThresholds,
  canReadThresholds,
  thresholdDecisionOffers,
  THRESHOLDS_PATH,
  thresholdText,
  thresholdTitle,
} from '@/modules/accounting/balance-watch/threshold-rules';
import {
  getThreshold,
  readApprovedThresholds,
} from '@/modules/accounting/balance-watch/threshold-service';
import { ExchangeRateStatusChip } from '@/modules/accounting/exchange-rates/components/exchange-rate-status-chip';
import { personLabel } from '@/modules/accounting/exchange-rates/rate-rules';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { BALANCE_WATCH_KINDS, labelFor } from '@/modules/accounting/reference-data';

export const metadata: Metadata = { title: 'Balance watch threshold' };

/** Who decided, by status; a superseded threshold keeps the decision that approved it. */
const DECIDED: Readonly<Record<string, string>> = {
  REJECTED: 'Rejected by',
  WITHDRAWN: 'Withdrawn by',
};

interface ThresholdPageProps {
  params: Promise<{ thresholdId: string }>;
}

/** One threshold, who acted on it, and the decisions the caller may take. */
export default async function ThresholdPage({ params }: ThresholdPageProps) {
  const { thresholdId } = await params;
  if (!uuidSchema.safeParse(thresholdId).success) notFound();
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const plainHeader = (
    <PageHeader eyebrow="Accounting · Balance watch" title="Balance watch threshold" />
  );
  if (resolved === null || !canReadThresholds(holder)) {
    return (
      <>
        {plainHeader}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [result, approved, currency, timeZone] = await Promise.all([
    load(getThreshold(thresholdId)),
    readApprovedThresholds(),
    readFunctionalCurrency(holder, null),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    if (result.problem.code === 'accounting.balance_watch_threshold_not_found') notFound();
    return (
      <>
        {plainHeader}
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  const threshold = result.value;
  const callerId = resolved.profile.user_id;
  const offers = thresholdDecisionOffers(threshold, callerId, holder);
  const names = await resolveUserNames(
    [threshold.proposedBy, threshold.decidedBy].filter((id) => id !== null),
  );
  const actedBy = (userId: string, at: string | null) => {
    const who = personLabel(userId, callerId, names);
    if (at === null) return who;
    const when = formatInstant(at, timeZone);
    return `${who}, ${when.date} at ${when.time}`;
  };
  const items: DescriptionItem[] = [
    {
      label: 'Applies to',
      value: `Accounts watched as ${labelFor(BALANCE_WATCH_KINDS, threshold.watchKind).toLowerCase()}`,
    },
    { label: 'Over when more than', value: thresholdText(threshold.amount, currency) },
    { label: 'Proposed by', value: actedBy(threshold.proposedBy, threshold.proposedAt) },
    ...(threshold.decidedBy === null
      ? []
      : [
          {
            label: DECIDED[threshold.status] ?? 'Approved by',
            value: actedBy(threshold.decidedBy, threshold.decidedAt),
          },
        ]),
    ...(threshold.decisionReason === null
      ? []
      : [{ label: 'Reason for rejecting', value: threshold.decisionReason }]),
  ];

  return (
    <>
      <RecordHero
        back={{ href: THRESHOLDS_PATH, label: 'Back to balance watch' }}
        avatar={{ kind: 'icon', icon: <VisibilityOutlined /> }}
        eyebrow="Accounting · Balance watch threshold"
        title={thresholdTitle(threshold)}
        subtitle={thresholdText(threshold.amount, currency)}
        status={<ExchangeRateStatusChip status={threshold.status} />}
        actions={
          threshold.status === 'APPROVED' && canProposeThresholds(holder) ? (
            <Button
              component={NextLink}
              href={`${THRESHOLDS_PATH}/new?kind=${threshold.watchKind}`}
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
            description="The person who proposed a threshold can withdraw it. A different person approves or rejects it."
          >
            <ThresholdDecisionActions
              thresholdId={threshold.id}
              offers={offers}
              approveDescription={approveThresholdDescription(threshold, approved, currency)}
              contextOrganisationId={resolved.context.organization.id}
            />
          </SectionCard>
        )}
      </Box>
    </>
  );
}
