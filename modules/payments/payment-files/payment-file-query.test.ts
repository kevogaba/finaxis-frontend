import { expect, it } from 'vitest';
import { parsePayFrom, parsePaymentFileQuery, paymentFileListApi } from './payment-file-query';

const ID = '5f000000-0000-4000-8000-000000000001';

it('reads the filter and the page from the address, and drops what is not one', () => {
  const query = parsePaymentFileQuery(new URLSearchParams('status=EXPORTED&page=2&size=50'));
  expect(paymentFileListApi(query)).toBe('/api/v1/payout-batches?status=EXPORTED&page=2&size=50');
  expect(parsePaymentFileQuery(new URLSearchParams('status=SENT'))).toEqual({ page: 0, size: 20 });
});

it('takes the account that pays only as an id', () => {
  expect(parsePayFrom(new URLSearchParams(`account_id=${ID}`))).toBe(ID);
  expect(parsePayFrom(new URLSearchParams('account_id=main'))).toBeNull();
  expect(parsePayFrom(new URLSearchParams())).toBeNull();
});
