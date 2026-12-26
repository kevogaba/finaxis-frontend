import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { toWireDate } from '@/lib/accounting/wire-date';
import type { BylawVersion } from '@/modules/administration/bylaws/bylaw-contract';
import { latestBylawVersion } from '@/modules/administration/bylaws/bylaw-service';
import {
  shareAccountPageSchema,
  shareAccountSchema,
  shareMovementPageSchema,
  shareStatementSchema,
} from './share-account-contract';
import { shareAccountsApiPath, type ShareAccountQuery } from './share-account-query';

const path = (accountId: string) => `/api/v1/share-accounts/${uuidSchema.parse(accountId)}`;

/** One page of accounts by number, of the branches the reader may view. */
export const listShareAccounts = (query: ShareAccountQuery) =>
  apiGet(shareAccountsApiPath(query), shareAccountPageSchema);

/** One account, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getShareAccount = cache(async (accountId: string) => {
  return await apiGet(path(accountId), shareAccountSchema);
});

/** One page of what moved an account, the newest first. */
export async function listShareMovements(accountId: string, query: { page: number; size: number }) {
  return await apiGet(
    `${path(accountId)}/movements${toQueryString({ page: query.page, size: query.size })}`,
    shareMovementPageSchema,
  );
}

/** One page of a statement, the oldest first. The dates are ISO; the cursor is sealed for this reader,
 * account and window. */
export async function getShareStatement(
  accountId: string,
  query: { from: string; to: string; cursor: string | null; size: number },
) {
  return await apiGet(
    `${path(accountId)}/statement${toQueryString({
      from: toWireDate(query.from),
      to: toWireDate(query.to),
      cursor: query.cursor ?? undefined,
      size: query.size,
    })}`,
    shareStatementSchema,
  );
}

/** The approved by-laws' values, or `null` where the reader can't see them or none are approved. */
export async function readBylaws(
  holder: PermissionHolder,
): Promise<BylawVersion['parameters'] | null> {
  if (!canTenantWide(holder, 'bylaw.view')) return null;
  const version = await load(latestBylawVersion('APPROVED'));
  return version.ok ? (version.value?.parameters ?? null) : null;
}
