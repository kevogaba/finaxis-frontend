import 'server-only';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { viewsLoans } from '../loans/loan-rules';
import { applicationActs, seesFinances } from './application-rules';
import { getApplication } from './application-service';

/** An application for one of its tabs, or `null` where the layout already says why there is none. */
export async function readApplicationForTab(applicationId: string) {
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsLoans(holder)) return null;
  const read = await load(getApplication(applicationId)); // cached: the layout's read
  if (!read.ok) return null;
  const { application } = read.value;
  const userId = selected.profile.user_id;
  return {
    detail: read.value,
    application,
    acts: applicationActs(application, userId, holder),
    finances: seesFinances(application, userId, holder),
    holder,
    ...selected,
  };
}
