import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { templateAccountPageSchema } from '@/modules/accounting/chart-templates/template-contract';
import {
  packReportingLinePageSchema,
  packTemplatePageSchema,
  packTemplateSchema,
} from './reference-data-contract';
import {
  packLinesApiPath,
  packTemplateAccountsApiPath,
  packTemplateApiPath,
  packTemplatesApiPath,
  type PackLinesQuery,
  type PackTemplatesQuery,
} from './reference-data-query';

/** One page of a pack's chart templates, by code and version (`regulatory_pack.view`). */
export function listPackTemplates(packId: string, query: PackTemplatesQuery) {
  return apiGet(packTemplatesApiPath(uuidSchema.parse(packId), query), packTemplatePageSchema);
}

/** One template, in any status. */
export function getPackTemplate(templateId: string) {
  return apiGet(packTemplateApiPath(uuidSchema.parse(templateId)), packTemplateSchema);
}

/** One page of a template's accounts, named in every language. */
export function listPackTemplateAccounts(
  templateId: string,
  paging: { page: number; size: number },
) {
  return apiGet(
    packTemplateAccountsApiPath(uuidSchema.parse(templateId), paging),
    templateAccountPageSchema,
  );
}

/** One page of a pack's reporting lines in force on a date. */
export function listPackReportingLines(packId: string, query: PackLinesQuery) {
  return apiGet(packLinesApiPath(uuidSchema.parse(packId), query), packReportingLinePageSchema);
}
