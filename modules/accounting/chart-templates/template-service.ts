import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { canTenantWide } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { getRegulatoryProfile } from '@/modules/administration/regulatory-profile/profile-service';
import { listGlAccounts } from '../chart/chart-service';
import {
  adoptionPageSchema,
  adoptionSchema,
  chartTemplatePageSchema,
  templateAccountPageSchema,
} from './template-contract';
import type { RequestState, TemplateLanguages, TemplatesQuery } from './template-rules';

const TEMPLATES = '/api/v1/accounting/chart-templates';
const ADOPTIONS = '/api/v1/accounting/chart-template-adoptions';

/** The templates the pack offers today, one page of the platform's largest size. None without a
 * pack in force. No route reads one template, so its page finds it here. */
export const listOfferedTemplates = cache(async () =>
  apiGet(`${TEMPLATES}?page=0&size=100`, chartTemplatePageSchema),
);

/** One page of an offered template's accounts, named in `language`. */
export async function listTemplateAccounts(
  templateId: string,
  query: { page: number; size: number; language: string },
) {
  const id = uuidSchema.parse(templateId);
  return await apiGet(
    `${TEMPLATES}/${id}/accounts${toQueryString({
      page: query.page,
      size: query.size,
      language_code: query.language,
    })}`,
    templateAccountPageSchema,
  );
}

/** One page of requests, newest first. */
export function listAdoptions(query: TemplatesQuery) {
  return apiGet(
    `${ADOPTIONS}${toQueryString({ ...query, status: query.status ?? undefined })}`,
    adoptionPageSchema,
  );
}

/** One request. A malformed id rejects. */
export async function getAdoption(adoptionId: string) {
  const id = uuidSchema.parse(adoptionId);
  return await apiGet(`${ADOPTIONS}/${id}`, adoptionSchema);
}

/** What would refuse a new request: one row of each is enough. */
export async function readRequestState(): Promise<RequestState> {
  const first = { page: 0, size: 1 };
  const [pending, approved, chart] = await Promise.all([
    listAdoptions({ ...first, status: 'PENDING_APPROVAL' }),
    listAdoptions({ ...first, status: 'APPROVED' }),
    listGlAccounts({
      cursor: null,
      trail: [],
      size: 1,
      control: null,
      search: null,
      malformed: false,
    }),
  ]);
  return {
    pending: pending.items[0] ?? null,
    approved: approved.items[0] ?? null,
    chartStarted: chart.items.length > 0,
  };
}

/** The pack's languages. The template routes don't list them (AG-59), so someone who can't read the
 * regulatory profile is offered English, which every seeded template has. */
export async function templateLanguages(holder: PermissionHolder): Promise<TemplateLanguages> {
  const english = { codes: ['en'], defaultCode: 'en', complete: false };
  if (!canTenantWide(holder, 'regulatory_policy.view')) return english;
  const profile = await load(getRegulatoryProfile());
  if (!profile.ok) return english;
  return {
    codes: profile.value.supportedLanguages,
    defaultCode: profile.value.defaultLanguage,
    complete: true,
  };
}
