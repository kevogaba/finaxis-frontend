import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { HeaderActions } from '@/components/data-display/header-actions';
import { DECLARE_PATH, preparesInterest, PROPOSE_RATE_PATH } from '../interest-rules';

/** Both lists' actions: the header they share doesn't know which tab is open. */
export async function InterestListActions() {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  if (!preparesInterest(holder)) return null;
  return (
    <HeaderActions
      subject="yearly interest"
      primary={{ id: 'declare', label: 'Declare interest', href: DECLARE_PATH }}
      secondary={{ id: 'propose', label: 'Propose a rate', href: PROPOSE_RATE_PATH }}
    />
  );
}
