import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { toQueryString } from '@/lib/api/query-string';
import { memberConsentsSchema } from './consent-contract';

/** What a member agrees to now, and one page of everything they were asked. */
export async function getMemberConsents(
  memberId: string,
  { page, size }: { page: number; size: number },
) {
  return await apiGet(
    `/api/v1/members/${memberId}/consents${toQueryString({ page, size })}`,
    memberConsentsSchema,
  );
}
