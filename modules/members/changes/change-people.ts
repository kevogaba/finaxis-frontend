import 'server-only';
import type { BackendProfile } from '@/auth/context.types';
import { resolveUserNames } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';

/** Who the people of a change are to this reader. The platform gives ids only (MG-22). */
export async function readPeople(
  ids: readonly (string | null)[],
  profile: BackendProfile | undefined,
): Promise<(id: string) => string> {
  const me = profile?.user_id;
  const names = await resolveUserNames(ids.filter((id): id is string => id !== null && id !== me));
  return (id) => (id === me ? 'You' : (names.get(id) ?? `User ${shortId(id)}`));
}
