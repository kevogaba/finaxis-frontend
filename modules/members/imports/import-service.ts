import 'server-only';
import { apiGet, apiGetStream } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { PermissionHolder } from '@/auth/permissions';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import { importDetailSchema, importPageSchema, type MemberImport } from './import-contract';
import { importsPath, type ImportQuery } from './import-query';
import { readReport } from './import-report';

const pathOf = (importId: string) => `/api/v1/member-imports/${uuidSchema.parse(importId)}`;

/** One page of the institution's imports, the newest first. */
export const listImports = (query: ImportQuery) => apiGet(importsPath(query), importPageSchema);

/** The newest import, the only one that can be open, or `null` for none. */
export async function getLatestImport() {
  const { items } = await listImports({ page: 0, size: 1 });
  return items[0] ?? null;
}

export const getImport = (importId: string) => apiGet(pathOf(importId), importDetailSchema);

/** What the trial run found. It names lines and columns, and holds nothing of the file. */
export async function getImportReport(importId: string) {
  const response = await apiGetStream(`${pathOf(importId)}/report`);
  return readReport(await response.text());
}

/** Whether the decision needs somebody other than this person. Only who uploaded the file has to
 * know, so nobody else's page reads the setting. */
export async function readImportSwitch(
  batch: Pick<MemberImport, 'status' | 'proposedBy'>,
  userId: string | undefined,
  holder: PermissionHolder,
): Promise<SwitchState> {
  return batch.status === 'PENDING' && batch.proposedBy === userId
    ? readMakerCheckerSwitch('member_import', holder)
    : 'on';
}
