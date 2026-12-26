import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { switchRequestPageSchema, switchRequestSchema } from './switch-request-contract';
import { switchRequestListApiPath, type SwitchRequestListQuery } from './switch-request-query';

/** One bounded page of the institution's requests, the newest first, under `settings.view`. */
export const listSwitchRequests = (query: SwitchRequestListQuery) =>
  apiGet(switchRequestListApiPath(query), switchRequestPageSchema);

/** What waits now: the platform keeps at most one for each check, so one page holds them all. */
export const listPendingSwitchRequests = () =>
  listSwitchRequests({ status: 'PENDING', page: 0, size: 100 });

/** `async`, so a malformed id rejects instead of throwing past `load()`. */
export const getSwitchRequest = async (requestId: string) =>
  await apiGet(
    `/api/v1/tenant/maker-checker-switch-requests/${uuidSchema.parse(requestId)}`,
    switchRequestSchema,
  );
