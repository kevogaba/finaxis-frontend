import { z } from 'zod';
import { uuidSchema } from '@/lib/api/wire';
import { decimalSchema } from '@/modules/accounting/reports/report-contract';

/** Money the institution holds for a member (`/api/v1/members/{id}/held-money`, platform #573, ADR 0067
 * M6): one entry for each branch whose books hold some, that the reader can view. */
export const heldMoneySchema = z
  .object({
    currency_code: z.string(),
    branches: z.array(z.object({ branch_id: uuidSchema, amount: decimalSchema })).readonly(),
  })
  .transform(({ currency_code, branches }) => ({
    currencyCode: currency_code,
    branches: branches.map(({ branch_id, amount }) => ({ branchId: branch_id, amount })),
  }));

export type HeldMoney = z.output<typeof heldMoneySchema>;
