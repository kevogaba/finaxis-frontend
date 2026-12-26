import 'server-only';
import { cache } from 'react';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { admissionFeeSchema } from './fee-contract';

/** A member's entrance fee (`member.view`, target-aware). Cached for the request: the header of an
 * approved application and its Overview read it once between them. */
export const getAdmissionFee = cache(async (memberId: string) => {
  return await apiGet(
    `/api/v1/members/${uuidSchema.parse(memberId)}/admission-fee`,
    admissionFeeSchema,
  );
});
