import 'server-only';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { identityChecksSchema } from './verification-contract';

/** One page of the checks of one of a member's numbers, the newest first. */
export async function listIdentityChecks(
  memberId: string,
  identifierId: string,
  { page, size }: { page: number; size: number },
) {
  return await apiGet(
    `/api/v1/members/${uuidSchema.parse(memberId)}/identifiers/${uuidSchema.parse(identifierId)}/verifications${toQueryString({ page, size })}`,
    identityChecksSchema,
  );
}
