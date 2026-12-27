import { expect, it } from 'vitest';
import { payBackBody, payBackSchema, PREFERRED } from './pay-back-form';

const schema = payBackSchema('KES', '2000.00');
const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const said = (values: object) => schema.safeParse(values).error?.issues.map((i) => i.message);

it('takes as much as is held, and no more', () => {
  expect(said({ amount: '2000', channel: 'CASH' })).toBeUndefined();
  expect(said({ amount: '2000.01', channel: 'CASH' })).toEqual([
    'The branch holds less than this.',
  ]);
});

it.each(['', '0', '-5', 'ten', '1.234'])('refuses the amount %j once', (amount) => {
  expect(said({ amount, channel: PREFERRED })).toHaveLength(1);
});

it('leaves the way to the member’s own choice unless one was made', () => {
  const amount = '500.00';
  const sent = payBackBody('branch', { amount, channel: PREFERRED }, KEY);
  expect(sent).toMatchObject({ branch_id: 'branch', amount, channel: null });
  expect(sent.reference).not.toBe('');
  // A retry of the same form names the same payment.
  expect(payBackBody('branch', { amount, channel: 'CHEQUE' }, KEY)).toEqual({
    ...sent,
    channel: 'CHEQUE',
  });
});
