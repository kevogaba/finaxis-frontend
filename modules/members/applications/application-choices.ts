import 'server-only';
import type { BackendProfile } from '@/auth/context.types';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import type { SelectOption } from '@/lib/countries';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { latestBylawVersion } from '@/modules/administration/bylaws/bylaw-service';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';
import { getRegulatoryProfile } from '@/modules/administration/regulatory-profile/profile-service';
import { captureBranchOptions, languageOptions, memberTypeOptions } from './application-rules';
import { isoOf } from './application-schemas';

export interface ApplicationChoices {
  branches: SelectOption[];
  /** Under the Home branch field when there are more branches than were read. */
  branchesNote?: string;
  languages: SelectOption[];
  /** The pack's default language, or `''` for a reader who can't see the pack. */
  defaultLanguage: string;
  /** The country the institution works in, or `''` the same way. */
  marketCode: string;
}

/** The home branches, languages and country an application's forms offer this person. The pack is
 * read only with its own permission, and a failed read is the same as none. */
export async function applicationChoices(
  profile: BackendProfile,
  current?: { language: string },
): Promise<ApplicationChoices> {
  const holder = permissionHolder(profile);
  const [index, pack] = await Promise.all([
    getBranchIndexResult(),
    canTenantWide(holder, 'regulatory_policy.view') ? load(getRegulatoryProfile()) : null,
  ]);
  const known = pack?.ok ? pack.value : null;
  const own = [profile.selected_branch, ...profile.branches].flatMap((branch) =>
    branch ? [{ id: branch.id, name: branch.name }] : [],
  );
  return {
    branches: captureBranchOptions(holder, index.entries, own),
    branchesNote: index.capped ? 'Only the first 500 branches are listed.' : undefined,
    languages: languageOptions(known, current?.language),
    defaultLanguage: known?.defaultLanguage ?? '',
    marketCode: known?.marketCode ?? '',
  };
}

/** The types of member an application can be started for, by the by-laws in force. */
export async function startTypes(profile: BackendProfile): Promise<SelectOption[]> {
  if (!canTenantWide(permissionHolder(profile), 'bylaw.view')) {
    return memberTypeOptions(undefined, '');
  }
  const [approved, businessDate] = await Promise.all([
    load(latestBylawVersion('APPROVED')),
    load(getBusinessDate()), // refused without `business_date.view`
  ]);
  if (!approved.ok) return memberTypeOptions(undefined, '');
  return memberTypeOptions(
    approved.value && {
      allowedMemberTypes: approved.value.parameters.allowedMemberTypes,
      effectiveFrom: isoOf(approved.value.effectiveFrom),
    },
    businessDate.ok ? isoOf(businessDate.value.date) : null,
  );
}
