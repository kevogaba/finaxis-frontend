import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import type { DecisionStatus } from '../lending-decision';
import { policyPageSchema, policyRouteSchema, policySchema } from './policy-contract';
import { inForceOn, startsLater, type CurrentPolicies, type TriedLoan } from './policy-rules';

export const POLICIES_API = '/api/v1/tenant/loan-approval-policies';

interface PolicyQuery {
  page: number;
  size: number;
  code?: string;
  status?: DecisionStatus;
}

/** One page of every version, by code and then the newest first. */
export const listPolicies = ({ page, size, code, status }: PolicyQuery) =>
  apiGet(`${POLICIES_API}${toQueryString({ code, status, page, size })}`, policyPageSchema);

/** One version, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getPolicy = cache(async (policyId: string) => {
  return await apiGet(`${POLICIES_API}/${uuidSchema.parse(policyId)}`, policySchema);
});

/** The version of a code that the next one follows, the one that waits, and the one in force today,
 * which is among the latest superseded ones while the approved one has yet to start. */
export async function getCurrentPolicies(
  code: string,
  holder: PermissionHolder,
): Promise<CurrentPolicies> {
  const [{ items: approvedOnes }, pending, today] = await Promise.all([
    listPolicies({ code, status: 'APPROVED', page: 0, size: 1 }),
    listPolicies({ code, status: 'PENDING', page: 0, size: 1 }),
    depositsToday(holder),
  ]);
  const approved = approvedOnes[0] ?? null;
  const replaced =
    approved !== null && startsLater(approved, today)
      ? (await listPolicies({ code, status: 'SUPERSEDED', page: 0, size: 20 })).items
      : [];
  return {
    inForce: inForceOn([...approvedOnes, ...replaced], today),
    approved,
    pending: pending.items[0] ?? null,
  };
}

/** The stages a loan would go through, under a version of any status. The platform stores nothing. */
export async function getPolicyRoute(policyId: string, { amount, kinds }: TriedLoan) {
  const query = toQueryString({ amount, flags: kinds.join(',') || undefined });
  const { stages } = await apiGet(
    `${POLICIES_API}/${uuidSchema.parse(policyId)}/route${query}`,
    policyRouteSchema,
  );
  return stages;
}
