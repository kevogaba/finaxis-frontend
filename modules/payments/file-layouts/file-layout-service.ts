import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { fileLayoutPageSchema, fileLayoutSchema } from './file-layout-contract';
import { layoutListApiPath, type LayoutQuery } from './file-layout-query';

/** One page of file layouts, by code. */
export function listFileLayouts(query: LayoutQuery) {
  return apiGet(layoutListApiPath(query), fileLayoutPageSchema);
}

/** One layout, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getFileLayout = cache(async (layoutId: string) => {
  return await apiGet(
    `/api/v1/tenant/payment-file-profiles/${uuidSchema.parse(layoutId)}`,
    fileLayoutSchema,
  );
});
