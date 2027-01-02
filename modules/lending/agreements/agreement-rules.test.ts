import { describe, expect, it } from 'vitest';
import type { LoanKind } from '../loans/loan-contract';
import type { LoanOffer } from '../products/loan-product-contract';
import type { PayoutOutlook } from './agreement-contract';
import { payoutRefusal } from './agreement-explained';
import {
  agreementItems,
  keptBackText,
  offerCode,
  partProblem,
  payLabel,
  payoutItems,
  paysAt,
  returnedNote,
  startsAt,
} from './agreement-rules';
import { signingFormSchema } from './agreement-schemas';

const offer: LoanOffer = {
  ...{ offeredOn: '03-09-2026', expiresOn: '17-09-2026', digest: 'ab12cd34'.repeat(8) },
  quote: {
    ...{ currencyCode: 'KES', amount: '30000.00', netPayout: '29550.00', principal: '30000.00' },
    ...{ totalInterest: '1900.00', totalPayable: '31900.00', yearlyCost: '15.20' },
    charges: [
      { code: 'FEE', name: 'Processing fee', timing: 'DEDUCTED', role: 'FEES', amount: '450.00' },
    ],
    schedule: [],
  },
  ...{ method: 'REDUCING_ANNUITY', annualRate: '12', lateInterest: 'ACTUAL_BALANCE' },
  ...{ frequency: 'MONTHLY', allocationOrder: ['PENALTY', 'FEE', 'INTEREST', 'PRINCIPAL'] },
  ...{ prepayment: 'REDUCE_TERM', security: [{ kind: 'DEPOSITS', coverPercent: '30' }] },
  ...{ penalty: null, payoffCharges: [] },
};
const outlook: PayoutOutlook = {
  ...{ currencyCode: 'KES', amount: '15000.00', available: '40000.00', partsAllowed: true },
  ...{ charges: [], addedPrincipal: '15000.00', clearsLoanId: null, cleared: '0.00' },
  ...{ net: '15000.00', payerBar: null },
  dueOn: ['05-09-2026', '07-09-2026', '05-10-2026'],
};
const labels = (items: readonly { label: string }[]) => items.map(({ label }) => label);

describe('the agreement', () => {
  it('says what is kept back, what is received and what secures it', () => {
    const items = agreementItems(offer, 'Normal loan');
    expect(labels(items)).toEqual(
      expect.arrayContaining(['Processing fee', 'You receive', 'If you pay late', 'Security']),
    );
    expect(items.find(({ label }) => label === 'Processing fee')?.value).toMatch(
      /Kept back from what you receive\.$/,
    );
  });

  it('pays nothing out where only the payments of a running loan change', () => {
    const items = agreementItems(offer, 'Normal loan', 'RESTRUCTURE');
    expect(items.find(({ label }) => label === 'You receive')?.value).toMatch(/^Nothing\./);
    expect(items.find(({ label }) => label === 'You repay, of the loan')?.value).toMatch(/at most/);
    expect(agreementItems(offer, 'Normal loan', 'TOP_UP')).toContainEqual({
      label: 'You receive',
      value: expect.stringMatching(/less what clears your earlier loan/) as string,
    });
  });

  it('is paid out or started, never both', () => {
    const codes = ['loan.disburse', 'loan.view'];
    const holder = { permissions: codes, tenantPermissions: codes };
    const at = (kind: LoanKind) => {
      const agreed = { status: 'ACCEPTED', branchId: 'b', kind } as const;
      return [paysAt(agreed, holder), startsAt(agreed, holder)];
    };
    expect(at('NEW')).toEqual([true, false]);
    expect(at('TOP_UP')).toEqual([true, false]);
    expect(at('RESCHEDULE')).toEqual([false, true]);
    expect(startsAt({ status: 'DISBURSED', branchId: 'b', kind: 'RESCHEDULE' }, holder)).toBe(
      false,
    );
  });

  it('has a code short enough to compare by eye', () => {
    expect(offerCode(offer)).toBe('AB12 CD34');
  });

  it('warns about deposits only when they cover the loan', () => {
    expect(keptBackText(offer)).toMatch(/cover 30% of the loan/);
    expect(keptBackText({ security: [{ kind: 'GUARANTORS', coverPercent: '100' }] })).toBeNull();
  });

  it('asks for as many signers as the mandate, and for none of an individual', () => {
    const file = new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' });
    const signed = { signedBy: ['1e000000-0000-4000-8000-000000000001'], seen: true, file };
    expect(signingFormSchema(2).safeParse(signed).success).toBe(false);
    expect(signingFormSchema(1).safeParse(signed).success).toBe(true);
    expect(signingFormSchema(null).safeParse({ ...signed, signedBy: [] }).success).toBe(true);
  });
});

describe('the payout', () => {
  it('names what is paid now, and the next payment after today', () => {
    const items = payoutItems(outlook, '2026-09-07');
    expect(labels(items)).toEqual(['Paid out now', 'The member gets', 'Next payment due']);
    expect(items.at(-1)?.value).toMatch(/Oct/);
  });

  it('shows what clears an earlier loan only when something does', () => {
    expect(labels(payoutItems({ ...outlook, cleared: '9000.00' }, null))).toContain(
      'Clears the earlier loan',
    );
  });

  it('takes a part that is left and no more', () => {
    expect(partProblem('40000', '40000.00')).toBeNull();
    expect(partProblem('40000.01', '40000.00')).toMatch(/more than is left/);
    for (const wrong of ['', '0', '-5', '1,000']) {
      expect(partProblem(wrong, '40000.00')).toMatch(/Enter an amount/);
    }
  });

  it('offers the next part while some of the loan is left', () => {
    const paid = [
      { amount: '20000.00', cameBack: false },
      { amount: '40000.00', cameBack: true },
    ];
    const approvedAmount = '60000.00';
    expect(payLabel({ status: 'ACCEPTED', approvedAmount }, [])).toBe('Pay out');
    expect(payLabel({ status: 'DISBURSED', approvedAmount }, paid)).toBe('Pay the next part');
    expect(payLabel({ status: 'DISBURSED', approvedAmount: '20000' }, paid)).toBeNull();
    expect(payLabel({ status: 'DISBURSED', approvedAmount }, null)).toBeNull();
  });

  it('tells that money came back only while it can be paid again', () => {
    const back = [{ cameBack: true, returnedOn: '25-08-2026' }];
    expect(returnedNote({ status: 'ACCEPTED' }, back)).toMatch(/nothing is owed/);
    expect(returnedNote({ status: 'DISBURSED' }, back)).toBeNull();
    expect(returnedNote({ status: 'ACCEPTED' }, [])).toBeNull();
  });

  it('explains a refusal it knows, and leaves the rest', () => {
    expect(payoutRefusal('lending.loan_instalment_overdue')).toMatch(/overdue/);
    expect(payoutRefusal('lending.loan_not_active')).toMatch(/no longer runs/);
    expect(payoutRefusal('lending.member_not_eligible')).toMatch(/Open the member/);
    expect(payoutRefusal('internal_error')).toBeNull();
  });
});
