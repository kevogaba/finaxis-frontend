import 'server-only';
import { cache } from 'react';
import { canActAtBranch, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { latestBylawVersion } from '@/modules/administration/bylaws/bylaw-service';
import { listAccounts, type Choices } from '../accounts/settlement-account-service';
import { RECEIPT_RECORD } from '../payments-permissions';
import { chequeDetailsSchema, receivedChequePageSchema } from './cheque-contract';
import { accountPair } from './cheque-form';
import { CHEQUES_API, receivedChequesApiPath, type ChequeQuery } from './cheque-query';

export const listReceivedCheques = (query: ChequeQuery) =>
  apiGet(receivedChequesApiPath(query), receivedChequePageSchema);

/** One cheque; `null` for one the institution drew itself. */
export const getReceivedCheque = cache(async (chequeId: string) => {
  return await apiGet(`${CHEQUES_API}/${uuidSchema.parse(chequeId)}`, chequeDetailsSchema);
});

const ACCOUNTS_READ = 100;

/** The bank accounts the holder may record a cheque for, each with an account of its branch where
 * the cheque waits: from one page of 100 accounts. */
export async function chequeAccounts(
  holder: PermissionHolder,
): Promise<Choices & { currencyCode: string | null }> {
  const { items, page } = await listAccounts({
    ...{ status: 'APPROVED', page: 0, size: ACCOUNTS_READ },
  });
  const usable = items.filter(({ branchId }) => canActAtBranch(holder, RECEIPT_RECORD, branchId));
  const pairs = usable
    .filter(({ kind }) => kind === 'BANK')
    .flatMap((bank) => {
      const waiting = usable.filter(
        ({ kind, branchId, currencyCode }) =>
          kind === 'CHEQUE_CLEARING' &&
          branchId === bank.branchId &&
          currencyCode === bank.currencyCode,
      );
      return waiting.map((clearing) => ({
        value: accountPair(bank.id, clearing.id),
        label:
          waiting.length === 1
            ? `${bank.name} (${bank.code})`
            : `${bank.name} (${bank.code}), waiting in ${clearing.name}`,
        currencyCode: bank.currencyCode,
      }));
    });
  return {
    options: pairs
      .map(({ value, label }) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    truncated: page.totalItems > items.length,
    currencyCode: pairs[0]?.currencyCode ?? null,
  };
}

/** What the by-laws charge for a cheque that bounces: `null` for nothing, `undefined` where the
 * holder can't read them. */
export async function bounceFee(holder: PermissionHolder) {
  if (!canTenantWide(holder, 'bylaw.view')) return undefined;
  const bylaws = await load(latestBylawVersion('APPROVED'));
  if (!bylaws.ok) return undefined;
  return bylaws.value?.parameters.chequeBounceFee ?? null;
}
