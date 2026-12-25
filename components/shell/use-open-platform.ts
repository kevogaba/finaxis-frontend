'use client';

import { useRouter } from 'next/navigation';
import {
  isContextLost,
  isSessionExpired,
  selectBranchRequest,
  selectOrganisationRequest,
} from '@/components/context/context-api';
import { nextStepAfterOrganisation } from '@/components/context/use-context-selection';
import { useToast } from '@/components/providers/toast-provider';

/**
 * Leaves the society for the platform organisation, a real context change, and opens the platform
 * workspace. Answers `false` when the switch failed and can be
 * tried again, so the caller says what to do next.
 */
export function useOpenPlatform(platformOrganisationId: string) {
  const router = useRouter();
  const notify = useToast();

  return async (name: string): Promise<boolean> => {
    // Only the organisation POST can leave the switch stranded: once it succeeds the platform
    // organisation is already committed (spec §6.5), so a failed auto-pin below never answers
    // `false` — that would re-open the dialog on top of a token that already moved.
    let step: ReturnType<typeof nextStepAfterOrganisation>;
    try {
      step = nextStepAfterOrganisation(await selectOrganisationRequest(platformOrganisationId));
    } catch (error) {
      // An expired session never recovers on a retry, so go to login rather than offer one.
      if (!isSessionExpired(error)) return false;
      router.replace('/login?reason=session_expired');
      return true;
    }
    let pin: 'ok' | 'lost' | 'failed' = step === 'done-branch' ? 'ok' : 'failed';
    if (typeof step === 'object') {
      try {
        await selectBranchRequest(step.autoSelect);
        pin = 'ok';
      } catch (error) {
        // A 401 here means the session expired, not that the pin failed — that never succeeds on
        // its own refresh, so send the user straight to login like the dialog and the hook do,
        // with no toast or push.
        if (isSessionExpired(error)) {
          router.replace('/login?reason=session_expired');
          return true;
        }
        // A failed auto-pin still lands at All branches, exactly as closing the context dialog mid
        // auto-pin does — unless the branch endpoint also cleared the context cookie (403/409), in
        // which case there is nothing left to land on and the shared layout must send the user to
        // /select-context instead.
        pin = isContextLost(error) ? 'lost' : 'failed';
      }
    }
    if (pin === 'lost') {
      router.refresh();
      return true;
    }
    notify(pin === 'ok' ? `Switched to ${name}` : `Switched to ${name} · All branches`);
    router.push('/platform-admin');
    router.refresh();
    return true;
  };
}
