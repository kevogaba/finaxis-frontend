import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import {
  absoluteAmount,
  compareAmounts,
  formatAmount,
  trimToMinorUnit,
} from '@/lib/accounting/money';
import type { RevaluationPreview } from './revaluation-contract';

export const REVALUATIONS_PATH = '/accounting/fx-revaluations';

/** The preview of one period, where a run starts. */
export const periodRevaluationHref = (periodId: string) =>
  `${REVALUATIONS_PATH}/periods/${periodId}`;
/** The runs of one period. */
export const periodRunsHref = (periodId: string) =>
  `${REVALUATIONS_PATH}?fiscal_period_id=${periodId}`;

/** The platform checks every revaluation route tenant-wide. */
export const canReadRevaluations = (holder: PermissionHolder) =>
  canTenantWide(holder, 'fx_revaluation.view');
export const canRunRevaluation = (holder: PermissionHolder) =>
  canAllTenantWide(holder, withViews(['fx_revaluation.run']));

/** Where a period stands: `none` has nothing to revalue, `current` has nothing left to adjust. */
export type RevaluationState = 'missingRates' | 'none' | 'current' | 'due';

export function revaluationState(
  preview: Pick<RevaluationPreview, 'applicable' | 'missingRateCurrencies' | 'linesAdjusted'>,
): RevaluationState {
  if (preview.missingRateCurrencies.length > 0) return 'missingRates';
  if (!preview.applicable) return 'none';
  return preview.linesAdjusted === 0 ? 'current' : 'due';
}

const PERIOD_NOTES: Readonly<Record<string, string>> = {
  FUTURE: "This period isn't open yet.",
  CLOSED: 'This period is closed. Reopen it to run a revaluation.',
};

/**
 * Whether a run can start now, and the step it waits for when that is worth saying. `periodStatus`
 * and `ended` are null when the reader may not read them; the platform then decides. A run needs
 * something to adjust, since any other would only add an empty record: the page says which it is.
 */
export function openRun(input: {
  state: RevaluationState;
  periodStatus: string | null;
  ended: boolean | null;
}): { open: boolean; note?: string } {
  // With nothing to adjust, no step would open a run.
  if (input.state === 'none' || input.state === 'current') return { open: false };
  if (input.periodStatus === 'LOCKED') return { open: false };
  const note =
    PERIOD_NOTES[input.periodStatus ?? ''] ??
    (input.ended === false
      ? 'You can run this once the business date reaches the last day of the period.'
      : undefined);
  return note === undefined ? { open: input.state === 'due' } : { open: false, note };
}

/** `Gain KES 400.00`, `Loss KES 400.00` or `No change`: the sign is always in words. */
export function adjustmentText(adjustment: string, functionalCurrency: string): string {
  const sign = compareAmounts(adjustment, '0');
  if (sign === 0) return 'No change';
  const amount = formatAmount(
    trimToMinorUnit(absoluteAmount(adjustment), functionalCurrency),
    functionalCurrency,
    undefined,
    'code',
  );
  return `${sign === 1 ? 'Gain' : 'Loss'} ${amount}`;
}
