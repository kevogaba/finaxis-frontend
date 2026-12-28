import 'server-only';
import { cache } from 'react';
import type { PermissionHolder } from '@/auth/permissions';
import { load, type Loaded } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { readMakerCheckerSwitch } from '@/modules/administration/settings/settings-service';
import type { Receipt } from '../receipts/receipt-contract';
import { listReceipts } from '../receipts/receipt-service';
import type { Cycle } from './cycle-contract';
import {
  remittanceLinePageSchema,
  remittancePageSchema,
  remittanceSchema,
  remittanceSummarySchema,
} from './remittance-contract';
import {
  REMITTANCES_API,
  remittanceLinesApi,
  remittancesApi,
  type RemittanceLineQuery,
} from './remittance-query';

/** The files shown on a month's page: nearly always there is one. */
const LATEST_FILES = 5;
/** The payments offered to join a file to. */
const LATEST_PAYMENTS = 20;

/** The latest files of a month, the newest first. */
export async function latestRemittances(cycleId: string) {
  return await apiGet(
    remittancesApi(uuidSchema.parse(cycleId), LATEST_FILES),
    remittancePageSchema,
  );
}

export const getRemittance = cache(async (remittanceId: string) => {
  return await apiGet(`${REMITTANCES_API}/${uuidSchema.parse(remittanceId)}`, remittanceSchema);
});

export async function getRemittanceSummary(remittanceId: string) {
  return await apiGet(
    `${REMITTANCES_API}/${uuidSchema.parse(remittanceId)}/summary`,
    remittanceSummarySchema,
  );
}

export async function listRemittanceLines(remittanceId: string, query: RemittanceLineQuery) {
  return await apiGet(
    remittanceLinesApi(uuidSchema.parse(remittanceId), query),
    remittanceLinePageSchema,
  );
}

/** Whether somebody else must approve who stays unpaid. */
export const readShortfallSwitch = (holder: PermissionHolder) =>
  readMakerCheckerSwitch('checkoff_shortfalls', holder);

export interface EmployerPayments {
  payments: Receipt[];
  /** Whether the employer has older ones that aren't offered. */
  truncated: boolean;
}

/** What the employer paid, the latest first. A payment that explains another file is among them,
 * because the platform doesn't say so (PG-21). */
export async function employerPayments({
  employerId,
  currencyCode,
}: Pick<Cycle, 'employerId' | 'currencyCode'>): Promise<Loaded<EmployerPayments>> {
  const read = await load(
    listReceipts({ employerId, status: 'SPLIT', page: 0, size: LATEST_PAYMENTS }),
  );
  if (!read.ok) return read;
  const { items, page } = read.value;
  return {
    ok: true,
    value: {
      payments: items.filter((receipt) => receipt.currencyCode === currencyCode),
      truncated: page.totalItems > items.length,
    },
  };
}
