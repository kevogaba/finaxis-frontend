import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { settingSchema } from '@/modules/administration/settings/settings-contract';
import {
  closeEvidenceSchema,
  closeReadinessSchema,
  closePreviewSchema,
  closeRequestPageSchema,
  fiscalPeriodPageSchema,
  fiscalPeriodSchema,
  fiscalYearPageSchema,
  fiscalYearSchema,
} from './fiscal-contract';

export const FISCAL_YEARS = '/api/v1/accounting/fiscal-years';
export const FISCAL_PERIODS = '/api/v1/accounting/fiscal-periods';

/** One page of fiscal years, newest first. */
export function listFiscalYears(query: { page: number; size: number }) {
  return apiGet(`${FISCAL_YEARS}${toQueryString(query)}`, fiscalYearPageSchema);
}

/** One read per request: the year record and its periods share it. A malformed id rejects. */
export const getFiscalYear = cache(async (yearId: string) => {
  const id = uuidSchema.parse(yearId);
  return await apiGet(`${FISCAL_YEARS}/${id}`, fiscalYearSchema);
});

/** What closing the year's last period would post, from what is in the ledger now. */
export async function getClosePreview(yearId: string) {
  const id = uuidSchema.parse(yearId);
  return await apiGet(`${FISCAL_YEARS}/${id}/close-preview`, closePreviewSchema);
}

/** One page of a year's periods, in date order. `status` is sent only when set. */
export async function listFiscalPeriods(query: {
  fiscalYearId: string;
  status: string | null;
  page: number;
  size: number;
}) {
  const yearId = uuidSchema.parse(query.fiscalYearId);
  return await apiGet(
    `${FISCAL_PERIODS}${toQueryString({
      fiscal_year_id: yearId,
      status: query.status ?? undefined,
      page: query.page,
      size: query.size,
    })}`,
    fiscalPeriodPageSchema,
  );
}

/** One read per request: the period record, its actions and its evidence share it. */
export const getFiscalPeriod = cache(async (periodId: string) => {
  const id = uuidSchema.parse(periodId);
  return await apiGet(`${FISCAL_PERIODS}/${id}`, fiscalPeriodSchema);
});

/**
 * The period's close evidence, or `null` when it was never closed: the backend answers `204` with
 * no body, which `apiGet` returns as `undefined`. A reopened period keeps its latest close's evidence.
 */
export async function getCloseEvidence(periodId: string) {
  const id = uuidSchema.parse(periodId);
  const evidence = await apiGet(
    `${FISCAL_PERIODS}/${id}/close-evidence`,
    closeEvidenceSchema.optional(),
  );
  return evidence ?? null;
}

/** Everything that would refuse the close of an open period as the books stand. */
export async function getCloseReadiness(periodId: string, beforePeriodEnd: boolean) {
  const id = uuidSchema.parse(periodId);
  return await apiGet(
    `${FISCAL_PERIODS}/${id}/close-readiness${toQueryString({ before_period_end: String(beforePeriodEnd) })}`,
    closeReadinessSchema,
  );
}

/** One page of a period's close requests, newest first (the history table's own page). */
export async function listCloseRequests(periodId: string, query: { page: number; size: number }) {
  const id = uuidSchema.parse(periodId);
  return await apiGet(
    `${FISCAL_PERIODS}/${id}/close-requests${toQueryString(query)}`,
    closeRequestPageSchema,
  );
}

/**
 * The period's pending close request, or `null` (R2). The backend lists newest first and holds at
 * most one pending request per period, so item 0 is the pending one when it is pending at all. This
 * read is separate from the history page, so the pending card never depends on which page is open.
 */
export async function getPendingCloseRequest(periodId: string) {
  const id = uuidSchema.parse(periodId);
  const page = await apiGet(
    `${FISCAL_PERIODS}/${id}/close-requests?page=0&size=1`,
    closeRequestPageSchema,
  );
  const [newest] = page.items;
  return newest?.status === 'PENDING' ? newest : null;
}

/**
 * The tenant's close-approval switch (R1). Polarity is the opposite of the admin switches: on only
 * for the stored literal `"true"`, unset is off (MakerCheckerPolicy.requiredForPeriodClose). Unknown
 * without `settings.view` tenant-wide, or when the read fails, so the page offers both actions.
 */
export async function readPeriodCloseSwitch(holder: PermissionHolder): Promise<SwitchState> {
  if (!canTenantWide(holder, 'settings.view')) return 'unknown';
  const read = await load(
    apiGet('/api/v1/tenant/settings/require_maker_checker_for_period_close', settingSchema),
  );
  if (!read.ok) return 'unknown';
  return read.value.value === 'true' ? 'on' : 'off';
}

/** A year or period that does not exist, or an unknown `fiscal_year_id`. */
export function isFiscalNotFound(code: string | null): boolean {
  return code === 'accounting.fiscal_period_not_found' || code === 'resource_not_found';
}

/** A `page` or `size` out of range (a hand-edited URL): the page redirects to its first page. */
export function isPageInvalid(code: string | null): boolean {
  return (
    code === 'accounting.fiscal_calendar_page_invalid' || code === 'accounting.history_page_invalid'
  );
}
