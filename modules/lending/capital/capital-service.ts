import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { getRegulatoryProfile } from '@/modules/administration/regulatory-profile/profile-service';
import type { DecisionStatus } from '../lending-decision';
import { capitalPageSchema, capitalSchema } from './capital-contract';
import { legalSharesOf, type LegalShares } from './capital-rules';

export const CAPITAL_API = '/api/v1/tenant/core-capital-figures';

/** One page of figures, the latest date first. */
export const listCapital = ({
  page,
  size,
  status,
}: {
  page: number;
  size: number;
  status?: DecisionStatus;
}) => apiGet(`${CAPITAL_API}${toQueryString({ status, page, size })}`, capitalPageSchema);

/** One figure, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getCapital = cache(async (figureId: string) => {
  return await apiGet(`${CAPITAL_API}/${uuidSchema.parse(figureId)}`, capitalSchema);
});

/** The figure loans are checked against, which is the approved one of the latest date, and the one
 * that waits: at most one of each. */
export const getCurrentCapital = cache(async () => {
  const [approved, pending] = await Promise.all([
    listCapital({ status: 'APPROVED', page: 0, size: 1 }),
    listCapital({ status: 'PENDING', page: 0, size: 1 }),
  ]);
  return { inUse: approved.items[0] ?? null, pending: pending.items[0] ?? null };
});

/** What the law lets one member owe, or `null` where the reader can't see the law's values. */
export async function readLegalShares(holder: PermissionHolder): Promise<LegalShares | null> {
  if (!canTenantWide(holder, 'regulatory_policy.view')) return null;
  const profile = await load(getRegulatoryProfile());
  return profile.ok ? legalSharesOf(profile.value.parameters) : null;
}
