import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { compareAmounts } from '@/lib/accounting/money';
import { load, type Loaded } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import type { SelectOption } from '@/lib/countries';
import {
  viewsPaymentFiles,
  viewsPayouts,
  viewsReceipts,
  viewsTills,
} from '../payments-permissions';
import { countOfPayouts } from '../payment-files/payment-file-rules';
import { listPaymentFiles } from '../payment-files/payment-file-service';
import { movementPath } from '../movements/movement-rules';
import { getMovement } from '../movements/movement-service';
import { payoutPath } from '../payouts/payout-rules';
import { getPayout } from '../payouts/payout-service';
import { receiptPath } from '../receipts/receipt-rules';
import { getReceipt } from '../receipts/receipt-service';
import {
  differenceDetailsSchema,
  differencePageSchema,
  type Difference,
  type DifferenceDetails,
} from './difference-contract';
import { DIFFERENCES_API, differencesApi, type DifferenceQuery } from './difference-query';

/** One page of differences, the oldest first. */
export const listDifferences = (query: DifferenceQuery) =>
  apiGet(differencesApi(query), differencePageSchema);

export const getDifference = cache(async (differenceId: string) => {
  return await apiGet(
    `${DIFFERENCES_API}/${uuidSchema.parse(differenceId)}`,
    differenceDetailsSchema,
  );
});

/** Something we recorded, as a difference about it names it. */
export interface NamedRecord {
  name: string;
  amount: string;
  href: string;
}

/** The receipt, payout or movement a difference is about; `null` when there is none, or the reader can't see it. */
export async function recordOf(
  { record }: Pick<Difference, 'record'>,
  holder: PermissionHolder,
): Promise<NamedRecord | null> {
  if (record?.kind === 'RECEIPT' && viewsReceipts(holder)) {
    const read = await load(getReceipt(record.id));
    if (!read.ok) return null;
    const { receipt } = read.value;
    return { name: receipt.number, amount: receipt.amount, href: receiptPath(record.id) };
  }
  if (record?.kind === 'PAYOUT' && viewsPayouts(holder)) {
    const read = await load(getPayout(record.id));
    if (!read.ok) return null;
    return { name: read.value.number, amount: read.value.amount, href: payoutPath(record.id) };
  }
  if (record?.kind === 'TRANSFER' && viewsTills(holder)) {
    const read = await load(getMovement(record.id));
    if (!read.ok) return null;
    return { name: 'Movement', amount: read.value.amount, href: movementPath(record.id) };
  }
  return null;
}

export interface DifferenceRow {
  difference: Difference;
  /** `null` when it is about no line, or the line can't be read. */
  line: DifferenceDetails['line'];
  record: NamedRecord | null;
}

/** What each difference of a page is about: the platform's list names neither line nor amount (PG-17), so
 * each is read once, at most the page's size. */
export const withSubjects = (
  differences: readonly Difference[],
  holder: PermissionHolder,
): Promise<DifferenceRow[]> =>
  Promise.all(
    differences.map(async (difference) => {
      const [details, record] = await Promise.all([
        difference.lineId === null ? null : load(getDifference(difference.id)),
        recordOf(difference, holder),
      ]);
      return { difference, line: details?.ok ? details.value.line : null, record };
    }),
  );

/** The payment files the bank may have taken as this one amount: made from the same account, among the
 * newest 100. */
export async function filesOfAmount(
  { difference, line }: DifferenceDetails,
  holder: PermissionHolder,
  timeZone: string,
): Promise<Loaded<SelectOption[]>> {
  if (line?.direction !== 'OUT' || !difference.open || !viewsPaymentFiles(holder)) {
    return { ok: true, value: [] };
  }
  const read = await load(listPaymentFiles({ page: 0, size: 100 }));
  if (!read.ok) return read;
  const value = read.value.items
    .filter(
      ({ accountId, status, totalAmount }) =>
        accountId === difference.accountId &&
        (status === 'EXPORTED' || status === 'SETTLED') &&
        compareAmounts(totalAmount, line.amount) === 0,
    )
    .map(({ id, payoutCount, exportedAt, proposedAt }) => {
      const { date, time } = formatInstant(exportedAt ?? proposedAt, timeZone);
      return { value: id, label: `${countOfPayouts(payoutCount)}, made ${date} · ${time}` };
    });
  return { ok: true, value };
}
