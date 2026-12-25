import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { discoverOrganisations } from '@/auth/context-service';
import { isPlatformOrganisation } from '@/config/application-context';
import { load } from '@/lib/api/load';

/** Discovery pages are 25 long, so this bounds the lookup at 100 organisations, as the switcher's. */
const MAX_PAGES = 4;

export interface OrganisationAccess {
  /** The platform organisation's name, for someone who belongs to it. */
  platform: string | null;
  /** Whether they can work in an organisation other than the selected one. */
  hasOthers: boolean;
}

/**
 * The other places a person working at `currentId` can go. The platform filters discovery after
 * paging (BG-23), so this follows `hasNext`, bounded, until the platform organisation turns up. A
 * failed read offers nothing more: Home still opens without it.
 */
export const readOrganisationAccess = cache(
  async (currentId: string): Promise<OrganisationAccess> => {
    const requestHeaders = await headers();
    let hasOthers = false;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const found = await load(discoverOrganisations(requestHeaders, page));
      if (!found.ok) break;
      const others = found.value.items.filter((item) => item.organisation_id !== currentId);
      hasOthers ||= others.length > 0;
      const platform = others.find((item) => isPlatformOrganisation(item.organisation_id));
      if (platform) return { platform: platform.display_name, hasOthers };
      if (!found.value.page.has_next) break;
    }
    return { platform: null, hasOthers };
  },
);
