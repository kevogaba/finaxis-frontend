import { z } from 'zod';
import type { StatusTone } from '@/components/data-display/status-chip';
import { parsePaging } from '@/lib/api/paging';
import { UUID_PATTERN } from '@/lib/api/wire';
import { LOAN_PAGE_SIZE, type LoanQuery } from './loan-query';
import { roundedMoney } from './loan-rules';

/** How late a loan is, in the steps the platform adds them up by. */
export const LATE_BANDS = [
  'DAYS_1_TO_30',
  'DAYS_31_TO_90',
  'DAYS_91_TO_180',
  'OVER_180_DAYS',
] as const;
export type LateBand = (typeof LATE_BANDS)[number];

export const arrearsSummarySchema = z
  .object({
    bands: z.array(
      z.object({
        band: z.enum(LATE_BANDS),
        currency_code: z.string(),
        loans: z.number().int(),
        overdue: z.string(),
      }),
    ),
  })
  .transform(({ bands }) =>
    bands.map(({ currency_code: currencyCode, ...band }) => ({ ...band, currencyCode })),
  );
export type LateTotal = z.output<typeof arrearsSummarySchema>[number];

export const LATE_LOANS_PATH = '/loans/late';

/** `param` is how the address names a band. */
export const BANDS: Record<
  LateBand,
  { label: string; param: string; from: number; to?: number; tone: StatusTone }
> = {
  DAYS_1_TO_30: { label: '1 to 30 days', param: '1-30', from: 1, to: 30, tone: 'warning' },
  DAYS_31_TO_90: { label: '31 to 90 days', param: '31-90', from: 31, to: 90, tone: 'warning' },
  DAYS_91_TO_180: { label: '91 to 180 days', param: '91-180', from: 91, to: 180, tone: 'error' },
  OVER_180_DAYS: { label: 'Over 180 days', param: 'over-180', from: 181, tone: 'error' },
};

export interface LateLoanQuery {
  branchId?: string;
  band?: LateBand;
  page: number;
  size: number;
}

/** URL to validated query. Every late loan shows until the list is narrowed. */
export function parseLateLoanQuery(params: URLSearchParams): LateLoanQuery {
  const branchId = params.get('branch_id');
  return {
    branchId: branchId !== null && UUID_PATTERN.test(branchId) ? branchId : undefined,
    band: LATE_BANDS.find((band) => BANDS[band].param === params.get('how_late')),
    ...parsePaging(params, LOAN_PAGE_SIZE),
  };
}

export const asLoanQuery = ({ band, ...query }: LateLoanQuery): LoanQuery => ({
  ...query,
  late: true,
  daysLateFrom: band && BANDS[band].from,
  daysLateTo: band && BANDS[band].to,
});

/** One band's tile. The platform leaves a band without a late loan out, and answers one row for each
 * currency. */
export function bandTotal(totals: readonly LateTotal[], band: LateBand) {
  const own = totals.filter((total) => total.band === band);
  return {
    loans: own.reduce((sum, { loans }) => sum + loans, 0),
    caption:
      own.length === 0
        ? 'Nothing overdue'
        : `${own.map((total) => roundedMoney(total.overdue, total.currencyCode)).join(' and ')} overdue`,
  };
}
