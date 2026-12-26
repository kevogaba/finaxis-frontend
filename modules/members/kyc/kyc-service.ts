import 'server-only';
import { cache } from 'react';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { upkeepReadinessSchema } from '../applications/readiness-contract';
import {
  guarantorSchema,
  kycReviewPageSchema,
  queuedReviewPageSchema,
  standingSchema,
} from './kyc-contract';
import { kycQueuePath, type KycQuery } from './kyc-query';

const path = (memberId: string) => `/api/v1/members/${uuidSchema.parse(memberId)}`;

/** One page of the reviews still to be done (`member.view`, target-aware), the earliest due first. */
export const listOpenReviews = (query: KycQuery) =>
  apiGet(kycQueuePath(query), queuedReviewPageSchema);

/** One page of a member's reviews, the newest first. */
export const listMemberReviews = (
  memberId: string,
  { page, size }: { page: number; size: number },
) => apiGet(`${path(memberId)}/kyc-reviews${toQueryString({ page, size })}`, kycReviewPageSchema);

/** The member's newest review, the only one that can still be open, or `null` for none. Read once
 * for the header and the tab. */
export const getLatestReview = cache(async (memberId: string) => {
  const { items } = await listMemberReviews(memberId, { page: 0, size: 1 });
  return items[0] ?? null;
});

/** What the member's open review still needs (`member.view` at the home branch). Read once for the
 * header and the tab, and only where one is open: there is no other to read. */
export const getReviewReadiness = cache((memberId: string) =>
  apiGet(`${path(memberId)}/kyc-reviews/readiness`, upkeepReadinessSchema),
);

/** What a member can do now, and until when (`member.view` at the home branch). */
export const getStanding = (memberId: string) =>
  apiGet(`${path(memberId)}/standing`, standingSchema);

/** Whether a member may guarantee a loan, and why not (`member.view` at the home branch). */
export const getGuarantorEligibility = (memberId: string) =>
  apiGet(`${path(memberId)}/guarantor-eligibility`, guarantorSchema);
