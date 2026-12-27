import { expect, it } from 'vitest';
import { isFiltered, parsePayoutQuery, payoutListApi } from './payout-query';

const ID = '5f000000-0000-4000-8000-000000000101';
const parse = (query: string) => parsePayoutQuery(new URLSearchParams(query));

it('keeps what the platform takes', () => {
  const query = parse(
    `payout_number=+P00000101+&channel=CASH&status=FAILED&branch_id=${ID}&member_id=${ID}&page=2`,
  );
  expect(isFiltered(query)).toBe(true);
  expect(payoutListApi(query)).toBe(
    `/api/v1/payouts?payout_number=P00000101&channel=CASH&status=FAILED&branch_id=${ID}&member_id=${ID}&page=${String(query.page)}&size=20`,
  );
});

it('drops what it would refuse', () => {
  const query = parse(
    `payout_number=${'9'.repeat(41)}&channel=PIGEON&status=LOST&branch_id=here&member_id=him`,
  );
  expect(query).toEqual({ page: 0, size: 20 });
  expect(isFiltered(query)).toBe(false);
});
