import { shortId } from '@/lib/format';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';

/**
 * A close request names its people by user id only (R4): "You" for the caller, otherwise "Another
 * member" with the short id. No user read is open to every `fiscal_period.view` holder. A plain
 * module (no `use client`), so the server-rendered history and the client card can both import it.
 */
export function requesterLabel(id: string, callerId: string | null): string {
  return isSameUser(id, callerId) ? 'You' : `Another member (${shortId(id)})`;
}
