import 'server-only';
import { cache } from 'react';
import { apiGet, apiGetFresh } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  appropriationPageSchema,
  appropriationSchema,
  type Appropriation,
} from './appropriation-contract';
import { appropriationListQueryString, type AppropriationListQuery } from './appropriation-query';

export const APPROPRIATIONS = '/api/v1/accounting/surplus-appropriations';

/** One page of appropriations, newest first, without their lines. */
export async function listAppropriations(query: AppropriationListQuery) {
  return await apiGet(
    `${APPROPRIATIONS}${appropriationListQueryString(query)}`,
    appropriationPageSchema,
  );
}

/** One read afresh, for a check that must see a change made since the page's own read. */
export async function readAppropriation(appropriationId: string): Promise<Appropriation> {
  const id = uuidSchema.parse(appropriationId);
  return await apiGetFresh(`${APPROPRIATIONS}/${id}`, appropriationSchema);
}

/** One read per request: the record and its parts share it. A malformed id rejects. */
export const getAppropriation = cache(readAppropriation);

/** One that doesn't exist, or belongs to another organisation. */
export function isAppropriationNotFound(code: string | null): boolean {
  return code === 'accounting.appropriation_not_found' || code === 'resource_not_found';
}
