import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import type { Page } from '@/lib/api/wire';
import {
  configurationChangePageSchema,
  type ConfigurationChange,
} from './configuration-change-contract';
import {
  configurationChangePath,
  type ConfigurationChangeQuery,
} from './configuration-change-query';

/** One page of the tenant's configuration change log, newest first (`config_change.view`). */
export function listConfigurationChanges(
  query: ConfigurationChangeQuery,
  timeZone: string,
): Promise<Page<ConfigurationChange>> {
  return apiGet(configurationChangePath(query, timeZone), configurationChangePageSchema);
}
