import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import { overridePageSchema, overrideSchema, type OverrideStatus } from './override-contract';

const BASE = '/api/v1/tenant/business-date/overrides';

/** One page of the requests to end a day anyway, the newest day first. */
export const listOverrides = (query: { status?: OverrideStatus; page: number; size: number }) =>
  apiGet(`${BASE}${toQueryString({ ...query })}`, overridePageSchema);

/** The newest requests, enough to find those of the open day. */
export const newestOverrides = () => listOverrides({ page: 0, size: 20 });

export const getOverride = cache((id: string) =>
  apiGet(`${BASE}/${uuidSchema.parse(id)}`, overrideSchema),
);

export const readOverrideSwitch = (holder: PermissionHolder) =>
  readMakerCheckerSwitch('end_of_day_overrides', holder);
