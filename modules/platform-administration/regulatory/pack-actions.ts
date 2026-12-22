'use server';

import { unstable_rethrow } from 'next/navigation';
import { BackendApiError } from '@/auth/backend-api';
import type { PackOption } from './pack-contract';
import { listCountryPacks } from './pack-service';

/**
 * The Country field's pack lookup. `ready` carries the country's ACTIVE packs (`more` when the
 * platform has another page); `forbidden` is a 403 (no `regulatory_pack.view`); `unavailable` is
 * any other failure or a country code that is not two capital letters.
 */
export type PackLookup =
  | { kind: 'ready'; options: PackOption[]; more: boolean }
  | { kind: 'forbidden' }
  | { kind: 'unavailable' };

const COUNTRY_CODE = /^[A-Z]{2}$/;

/**
 * A read-only Server Action. It never calls `runServerAction` (which refreshes the page) or `load()`
 * (which redirects and would lose the typed form): a failure is an answer, not a navigation.
 */
export async function listPacksForCountry(countryCode: string): Promise<PackLookup> {
  if (!COUNTRY_CODE.test(countryCode)) return { kind: 'unavailable' };
  try {
    const page = await listCountryPacks(countryCode, 'ACTIVE');
    return {
      kind: 'ready',
      options: page.items.map((pack) => ({
        value: pack.packCode,
        label: `${pack.name} (${pack.packCode})`,
      })),
      more: page.page.hasNext,
    };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof BackendApiError && error.status === 403) return { kind: 'forbidden' };
    return { kind: 'unavailable' };
  }
}
