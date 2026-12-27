import 'server-only';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { heldMoneySchema } from './held-contract';
import { heldMoneyApi } from './held-rules';

export async function getHeldMoney(memberId: string) {
  return await apiGet(heldMoneyApi(uuidSchema.parse(memberId)), heldMoneySchema);
}
