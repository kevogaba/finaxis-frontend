import 'server-only';
import { cache } from 'react';
import type { BackendProfile } from '@/auth/context.types';
import { permissionHolder } from '@/auth/permissions';
import type { SelectOption } from '@/lib/countries';
import { load } from '@/lib/api/load';
import { getBranchIndexResult } from '@/lib/api/lookups';
import { apiGet } from '@/lib/api/tenant-api';
import { captureBranchOptions, languageOptions } from './application-rules';
import { captureOptionsSchema } from './readiness-contract';

/** The types and languages an application can have today (`member.capture`, at any branch). */
export const getCaptureOptions = cache(async () => {
  return await apiGet('/api/v1/members/capture-options', captureOptionsSchema);
});

/** Accepted whatever the regulatory pack says. */
const ALWAYS_ACCEPTED = ['en'];

export interface ApplicationChoices {
  branches: SelectOption[];
  /** Under the Home branch field when there are more branches than were read. */
  branchesNote?: string;
  languages: SelectOption[];
}

/** The home branches and languages an application's forms offer this person. */
export async function applicationChoices(
  profile: BackendProfile,
  current?: { language: string },
): Promise<ApplicationChoices> {
  const [index, options] = await Promise.all([getBranchIndexResult(), load(getCaptureOptions())]);
  const own = [profile.selected_branch, ...profile.branches].flatMap((branch) =>
    branch ? [{ id: branch.id, name: branch.name }] : [],
  );
  return {
    branches: captureBranchOptions(permissionHolder(profile), index.entries, own),
    branchesNote: index.capped ? 'Only the first 500 branches are listed.' : undefined,
    languages: languageOptions(
      options.ok ? options.value.languages : ALWAYS_ACCEPTED,
      current?.language,
    ),
  };
}
