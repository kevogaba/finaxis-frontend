import 'server-only';
import { getCurrentContextProfile } from '@/auth/context-service';
import type { BackendProfile } from '@/auth/context.types';
import { permissionHolder, type PermissionHolder } from '@/auth/permissions';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { load } from '@/lib/api/load';
import {
  postedBranchOptions,
  type PostedBranchOption,
} from '@/modules/accounting/posted-journals/posted-service';
import { referenceDate } from '@/modules/accounting/posted-journals/posted-query';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { canReadReports, reportScope } from './report-rules';

export type ReportContext =
  | { kind: 'forbidden' }
  | {
      kind: 'ready';
      holder: PermissionHolder;
      profile: BackendProfile;
      timeZone: string;
      scope: { tenantWide: boolean; branchIds: readonly string[] };
      branchOptions: readonly PostedBranchOption[];
      /** The reference date of a window as ISO: the business date, else today in the zone. */
      reference: string;
      selectedBranchId: string | null;
    };

/**
 * The reader's report context for a report page or the hub: forbidden unless the context resolved
 * and the reader may read reports anywhere. Makes no report read.
 */
export async function loadReportContext(): Promise<ReportContext> {
  const [selected, timeZone] = await Promise.all([
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  if (selected.kind !== 'resolved') return { kind: 'forbidden' };
  const holder = permissionHolder(selected.profile);
  if (!canReadReports(holder)) return { kind: 'forbidden' };

  const scope = reportScope(holder);
  const [branchOptions, businessDate] = await Promise.all([
    postedBranchOptions(scope, selected.profile),
    load(getBusinessDate()),
  ]);
  return {
    kind: 'ready',
    holder,
    profile: selected.profile,
    timeZone,
    scope,
    branchOptions,
    reference: referenceDate(businessDate.ok ? businessDate.value.date : null, timeZone),
    selectedBranchId: selected.profile.selected_branch?.id ?? null,
  };
}
