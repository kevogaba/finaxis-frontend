import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { regulatoryProfileSchema } from './profile-contract';

/**
 * The active institution's regulatory profile, read-only. The path names no tenant: the
 * organisation is the caller's active one (platform ADR 0060 W2). The platform authorises the read
 * (`regulatory_policy.view`, tenant-wide) and refuses an unbound tenant with a 409 that `load()`
 * settles as the problem's code.
 */
export function getRegulatoryProfile() {
  return apiGet('/api/v1/tenant/regulatory-profile', regulatoryProfileSchema);
}
