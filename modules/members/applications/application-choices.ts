import 'server-only';
import type { BackendProfile } from '@/auth/context.types';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import type { SelectOption } from '@/lib/countries';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { getRegulatoryProfile } from '@/modules/administration/regulatory-profile/profile-service';
import { captureBranchOptions, languageOptions } from './application-rules';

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
