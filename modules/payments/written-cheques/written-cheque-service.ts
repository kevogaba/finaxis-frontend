import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { load, type Loaded } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { listAccounts, type Choices } from '../accounts/settlement-account-service';
import { CHEQUES_API } from '../cheques/cheque-query';
import type { Payout } from '../payouts/payout-contract';
import {
  writtenChequeDetailsSchema,
  writtenChequePageSchema,
  type WrittenCheque,
} from './written-cheque-contract';
import { writtenChequesApi, type WrittenChequeQuery } from './written-cheque-query';
import { canWriteOn } from './written-cheque-rules';

export const listWrittenCheques = (query: WrittenChequeQuery) =>
  apiGet(writtenChequesApi(query), writtenChequePageSchema);

/** One cheque; `null` for one a member paid with. */
export const getWrittenCheque = cache(async (chequeId: string) => {
  return await apiGet(`${CHEQUES_API}/${uuidSchema.parse(chequeId)}`, writtenChequeDetailsSchema);
});

const LOOKED_AT = 100;

/** The cheque of one payout, among the newest 100 written for its member; `null` when it isn't
 * there. The platform doesn't find one by its payout. */
export async function chequeOfPayout({
  id,
  channel,
  memberId,
}: Pick<Payout, 'id' | 'channel' | 'memberId'>): Promise<Loaded<WrittenCheque | null>> {
  if (channel !== 'CHEQUE') return { ok: true, value: null };
  const read = await load(listWrittenCheques({ memberId, page: 0, size: LOOKED_AT }));
  if (!read.ok) return read;
  return { ok: true, value: read.value.items.find(({ payoutId }) => payoutId === id) ?? null };
}

/** The bank accounts the holder can write a payout's cheque on: of one page of 100 accounts. */
export async function chequeAccountChoices(
  payout: Pick<Payout, 'currencyCode' | 'branchId'>,
  holder: PermissionHolder,
): Promise<Choices> {
  const { items, page } = await listAccounts({ status: 'APPROVED', page: 0, size: LOOKED_AT });
  return {
    options: items
      .filter((account) => canWriteOn(account, payout, holder))
      .map(({ id, name, code }) => ({ value: id, label: `${name} (${code})` }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    truncated: page.totalItems > items.length,
  };
}
