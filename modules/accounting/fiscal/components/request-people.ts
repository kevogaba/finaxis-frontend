import { shortId } from '@/lib/format';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';

/**
 * Who acted: "You" for the caller, the name the record gives (`resolveUserNames`), or, for somebody
 * outside the organisation, "Another member" with the short id. A plain module (no `use client`), so
 * the server-rendered history and the client card can both import it.
 */
export function requesterLabel(
  id: string,
  callerId: string | null,
  names: ReadonlyMap<string, string>,
): string {
  return isSameUser(id, callerId) ? 'You' : (names.get(id) ?? `Another member (${shortId(id)})`);
}
