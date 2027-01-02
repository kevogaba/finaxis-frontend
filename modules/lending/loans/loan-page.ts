import 'server-only';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { getLoan } from './loan-service';
import { viewsLoans } from './loan-rules';

/** A loan for one of its tabs, or `null` where the layout already says why there is none. */
export async function readLoanForTab(loanId: string) {
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsLoans(holder)) return null;
  const read = await load(getLoan(loanId)); // cached: the layout's read
  return read.ok ? { loan: read.value, holder, ...selected } : null;
}
