import 'server-only';
import { cache } from 'react';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { getMemberRelatedParties } from '@/modules/members/record/member-record-service';
import { familyInfo, type DepositFamily } from '../families';
import {
  offsetPageSchema,
  offsetSchema,
  refundPageSchema,
  type OffsetStatus,
  type Refund,
  type RefundStatus,
} from './leaving-contract';

interface Paged<Status> {
  status?: Status;
  page: number;
  size: number;
}

/** One page of what one family paid back, the latest first, of the branches the reader may view. */
export const listRefunds = (family: DepositFamily, { status, page, size }: Paged<RefundStatus>) =>
  apiGet(
    `${familyInfo(family).refundsApi}${toQueryString({ status, page, size })}`,
    refundPageSchema,
  );

/** One page of the loans one family is asked to pay, the latest first. */
export const listOffsets = (family: DepositFamily, { status, page, size }: Paged<OffsetStatus>) =>
  apiGet(
    `${familyInfo(family).offsetsApi}${toQueryString({ status, page, size })}`,
    offsetPageSchema,
  );

export const getOffset = cache(async (family: DepositFamily, offsetId: string) => {
  return await apiGet(
    `${familyInfo(family).offsetsApi}/${uuidSchema.parse(offsetId)}`,
    offsetSchema,
  );
});

/** The names of the nominees refunds went to, by their id: one read for each member who has one, because
 * a refund names only the id (DG-13). One the reader can't open is left out. */
export async function nomineeNames(
  refunds: readonly Pick<Refund, 'memberId' | 'nomineeId'>[],
): Promise<ReadonlyMap<string, string>> {
  const members = [
    ...new Set(refunds.flatMap((one) => (one.nomineeId === null ? [] : [one.memberId]))),
  ];
  const read = await Promise.all(members.map((id) => load(getMemberRelatedParties(id))));
  return new Map(
    read.flatMap((one) =>
      one.ok ? one.value.parties.map((party) => [party.id, party.fullName] as const) : [],
    ),
  );
}
