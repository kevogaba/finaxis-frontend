import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet, apiGetFresh } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  openingBatchPageSchema,
  openingBatchSchema,
  openingLinePageSchema,
  openingReadinessSchema,
  OPENING_MAX_LINES,
  type OpeningBatch,
  type OpeningLine,
} from './opening-contract';
import { openingBatchListQueryString, type OpeningBatchListQuery } from './opening-query';

export const OPENING_BALANCES = '/api/v1/accounting/opening-balances';

/** The platform's page maximum for `/lines`: the editor reads the whole batch in pages of it. */
const LINE_READ_SIZE = 100;

/** One page of batches, newest first. */
export function listOpeningBatches(query: OpeningBatchListQuery) {
  return apiGet(`${OPENING_BALANCES}${openingBatchListQueryString(query)}`, openingBatchPageSchema);
}

/** A batch read afresh, for a check that must see a change made since the page's own read. */
export async function readOpeningBatch(batchId: string): Promise<OpeningBatch> {
  const id = uuidSchema.parse(batchId);
  return await apiGetFresh(`${OPENING_BALANCES}/${id}`, openingBatchSchema);
}

/** One read per request: the record and its parts share it. A malformed id rejects. */
export const getOpeningBatch = cache(readOpeningBatch);

/** One page of a batch's lines, by line number. */
export async function listOpeningLines(batchId: string, query: { page: number; size: number }) {
  const id = uuidSchema.parse(batchId);
  return await apiGet(
    `${OPENING_BALANCES}/${id}/lines${toQueryString({ page: query.page, size: query.size })}`,
    openingLinePageSchema,
  );
}

/** What would refuse a draft's submission, or a waiting batch's approval, as things stand now. */
export async function getOpeningProblems(batchId: string) {
  const id = uuidSchema.parse(batchId);
  return await apiGet(`${OPENING_BALANCES}/${id}/readiness`, openingReadinessSchema);
}

export type OpeningLinesRead =
  | { complete: true; batch: OpeningBatch; lines: readonly OpeningLine[] }
  /** The batch changed while its lines were being read, so the pages don't belong together. */
  | { complete: false };

/**
 * Every line of a batch, for the editor. A save replaces the whole set, so a line missing here is a
 * line deleted there: the pages are only returned when they are provably the whole set of one
 * version. The batch is read before and after; the row version must not have moved, and the lines
 * must number 1 to `line_count` with none missing. A failed page rejects.
 *
 * A named paging exception (AGENTS.md): bounded by the platform's own 2,000-line limit.
 */
export async function readAllOpeningLines(batchId: string): Promise<OpeningLinesRead> {
  const before = await readOpeningBatch(batchId);
  const count = before.lineCount ?? 0;
  if (count > OPENING_MAX_LINES) return { complete: false };
  const pages = await Promise.all(
    Array.from({ length: Math.ceil(count / LINE_READ_SIZE) }, (_, page) =>
      listOpeningLines(batchId, { page, size: LINE_READ_SIZE }),
    ),
  );
  const after = await readOpeningBatch(batchId);
  const lines = pages.flatMap((page) => page.items);
  const whole =
    after.rowVersion === before.rowVersion &&
    lines.length === count &&
    lines.every((line, index) => line.lineNumber === index + 1);
  return whole ? { complete: true, batch: before, lines } : { complete: false };
}

/** A batch that doesn't exist, or belongs to another organisation. */
export function isOpeningBatchNotFound(code: string | null): boolean {
  return code === 'accounting.opening_batch_not_found' || code === 'resource_not_found';
}
