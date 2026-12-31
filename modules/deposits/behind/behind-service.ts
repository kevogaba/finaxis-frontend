import 'server-only';
import { branchCursorPath, type BranchCursorQuery } from '@/lib/api/branch-cursor-query';
import { apiGet } from '@/lib/api/tenant-api';
import { depositArrearsPageSchema } from './behind-contract';

/** One page of the members behind today, by member id, in the branches the reader may view. */
export const listDepositArrears = (query: BranchCursorQuery) =>
  apiGet(
    branchCursorPath('/api/v1/deposits/bosa-contribution-arrears', query),
    depositArrearsPageSchema,
  );
