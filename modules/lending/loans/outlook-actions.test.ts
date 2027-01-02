import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const getRepaymentOutlook = vi.fn();
vi.mock('./loan-service', () => ({ getRepaymentOutlook }));
const { readRepaymentOutlook } = await import('./outlook-actions');

const LOAN = '64100000-0000-4000-8000-000000001000';
const coming = { payments: 2, nextAmount: '10.00', endsOn: '05-04-2028' };

describe('readRepaymentOutlook', () => {
  beforeEach(() => {
    getRepaymentOutlook.mockReset();
  });

  it('answers in words', async () => {
    getRepaymentOutlook.mockResolvedValue({
      ...{ currencyCode: 'KES', charges: [], clears: true, changesPlan: false },
      ...{ before: coming, after: coming },
    });
    expect(await readRepaymentOutlook(LOAN, '1200.50')).toBe('This clears the loan.');
    expect(getRepaymentOutlook).toHaveBeenCalledWith(LOAN, '1200.50');
  });

  it('puts nothing in an address that is no loan and no amount', async () => {
    expect(await readRepaymentOutlook('../members', '10')).toBeNull();
    expect(await readRepaymentOutlook(LOAN, '10&x=1')).toBeNull();
    expect(getRepaymentOutlook).not.toHaveBeenCalled();
  });

  it('says nothing to a teller who may not view loans', async () => {
    getRepaymentOutlook.mockRejectedValue(new Error('403'));
    expect(await readRepaymentOutlook(LOAN, '10')).toBeNull();
  });
});
