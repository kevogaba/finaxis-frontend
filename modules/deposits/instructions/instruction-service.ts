import 'server-only';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { familyInfo } from '../families';
import { accountLabel } from '../transfers/transfer-rules';
import { memberAccounts } from '../transfers/transfer-service';
import type { DepositAccount } from '../accounts/deposit-account-contract';
import {
  instructionPageSchema,
  instructionRunPageSchema,
  type Instruction,
  type InstructionRun,
} from './instruction-contract';

interface Paging {
  page: number;
  size: number;
}

export const instructionsApi = (accountId: string) =>
  `${familyInfo('savings').accountsApi}/${uuidSchema.parse(accountId)}/standing-instructions`;
const paged = (path: string, { page, size }: Paging) =>
  `${path}?page=${String(page)}&size=${String(size)}`;

/** The account's instructions, the newest first. */
export const listInstructions = (accountId: string, paging: Paging) =>
  apiGet(paged(instructionsApi(accountId), paging), instructionPageSchema);

/** What became of each due date, the newest first. */
export const listRuns = (accountId: string, instructionId: string, paging: Paging) =>
  apiGet(
    paged(`${instructionsApi(accountId)}/${uuidSchema.parse(instructionId)}/runs`, paging),
    instructionRunPageSchema,
  );

/** How far back one instruction is looked for: the platform has no read of one (DG-10). */
const NEWEST = 100;

/** One instruction, among the account's newest; `null` when it isn't there. */
export async function findInstruction(
  accountId: string,
  instructionId: string,
): Promise<Instruction | null> {
  const { items } = await listInstructions(accountId, { page: 0, size: NEWEST });
  return items.find(({ id }) => id === instructionId) ?? null;
}

/** The newest due date of each on a page, one read a row. One that can't be read is left out. */
export async function lastRuns(
  accountId: string,
  instructions: readonly Pick<Instruction, 'id'>[],
): Promise<Map<string, InstructionRun | null>> {
  const reads = await Promise.all(
    instructions.map(async ({ id }) => {
      const read = await load(listRuns(accountId, id, { page: 0, size: 1 }));
      return read.ok ? [[id, read.value.items[0] ?? null] as const] : [];
    }),
  );
  return new Map(reads.flat());
}

/** The names of the member's accounts that the reader may see; none when they can't be read. */
export async function accountNames(
  account: Pick<DepositAccount, 'memberId'>,
  holder: PermissionHolder,
): Promise<Map<string, string>> {
  const read = await load(memberAccounts(account.memberId, holder));
  if (!read.ok) return new Map();
  const { savings, bosa } = read.value;
  return new Map([...savings, ...bosa].map((each) => [each.id, accountLabel(each)]));
}
