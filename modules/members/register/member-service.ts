import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { memberPageSchema } from './member-contract';
import { registerApiPath, type MemberListQuery } from './member-query';

/** One page of the members the caller may see, by name, under `member.view` (target-aware). */
export function listMembers(query: MemberListQuery) {
  return apiGet(registerApiPath(query), memberPageSchema);
}
