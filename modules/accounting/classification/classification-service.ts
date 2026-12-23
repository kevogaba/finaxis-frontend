import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  classificationPageSchema,
  reportingLinePageSchema,
  requirementsSchema,
  unclassifiedPageSchema,
  type ReportingLine,
} from './classification-contract';
import type { UnclassifiedQuery } from './classification-rules';

const CLASSIFICATIONS = '/api/v1/accounting/classifications';
/** The platform allows at most 50 for an account, so one page holds them all. */
const HELD_MAX = 50;
const LINE_PAGE_SIZE = 100;
/** A picker's option set, not a list: at most 1,000 lines, saying so when there are more. */
const LINE_PAGE_CEILING = 10;

export const classificationsPath = (accountId: string) =>
  `/api/v1/accounting/gl-accounts/${accountId}/classifications`;

/** The account's reporting lines, by scheme and form (`gl_account.view`). */
export async function readClassifications(accountId: string) {
  const { items } = await apiGet(
    `${classificationsPath(uuidSchema.parse(accountId))}?size=${HELD_MAX}`,
    classificationPageSchema,
  );
  return items;
}

export const readRequirements = cache(() =>
  apiGet(`${CLASSIFICATIONS}/requirements`, requirementsSchema),
);

/** The lines of the pack in force, in the platform's order. */
export async function readReportingLines(): Promise<{ lines: ReportingLine[]; more: boolean }> {
  const lines: ReportingLine[] = [];
  for (let page = 0; page < LINE_PAGE_CEILING; page += 1) {
    const result = await apiGet(
      `${CLASSIFICATIONS}/reporting-lines${toQueryString({ page, size: LINE_PAGE_SIZE })}`,
      reportingLinePageSchema,
    );
    lines.push(...result.items);
    if (page + 1 >= result.page.totalPages) return { lines, more: false };
  }
  return { lines, more: true };
}

/** Accounts without a line, by code: under one scheme, else under the schemes the pack requires. */
export function listUnclassified({ scheme, page, size }: UnclassifiedQuery) {
  return apiGet(
    `${CLASSIFICATIONS}/incomplete${toQueryString({ scheme: scheme ?? undefined, page, size })}`,
    unclassifiedPageSchema,
  );
}
