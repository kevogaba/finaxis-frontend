import { describe, expect, it } from 'vitest';
import {
  EMPTY_INSTRUCTION,
  instructionBody,
  instructionFormSchema,
  type InstructionValues,
} from './instruction-schemas';

const ACCOUNT = '60100000-0000-4000-8000-000000000001';
const SIGNER = '1e000000-0000-4000-8000-000000000001';
const LIMITS = { currencyCode: 'KES', requiredSignatories: null, today: '2026-09-04' };
const good: InstructionValues = {
  ...EMPTY_INSTRUCTION,
  ...{ amount: '5000', target: 'DEPOSIT_ACCOUNT', to: ACCOUNT, startsOn: '2026-09-05' },
};
const wrong = (more: Partial<InstructionValues>, limits: object = {}) => {
  const read = instructionFormSchema({ ...LIMITS, ...limits }).safeParse({ ...good, ...more });
  return read.success ? [] : read.error.issues.map(({ path }) => path[0]);
};

describe('a new standing instruction', () => {
  it('needs an amount, a place for the money and a first day after today', () => {
    expect(wrong({})).toEqual([]);
    expect(wrong({ amount: '0' })).toEqual(['amount']);
    expect(wrong({ amount: '10.123' })).toEqual(['amount']);
    expect(wrong({ target: '' })).toEqual(['target']);
    expect(wrong({ to: '' })).toEqual(['to']);
    expect(wrong({ startsOn: '' })).toEqual(['startsOn']);
    expect(wrong({ startsOn: '2026-09-04' })).toEqual(['startsOn']);
    expect(wrong({ endsOn: '2026-09-04' })).toEqual(['endsOn']);
    expect(wrong({ endsOn: '2026-09-05' })).toEqual([]);
  });

  it('needs the people who sign only when money goes to the member', () => {
    const two = { requiredSignatories: 2 };
    expect(wrong({}, two)).toEqual([]);
    expect(wrong({ target: 'PAYOUT', signedBy: [SIGNER] }, two)).toEqual(['signedBy']);
    expect(wrong({ target: 'PAYOUT' })).toEqual([]);
  });

  it('sends only what its choice needs', () => {
    const sent = (more: Partial<InstructionValues>) =>
      instructionBody({ ...good, signedBy: [SIGNER], owed: 'FEE', ...more } as Parameters<
        typeof instructionBody
      >[0]);
    expect(sent({ endsOn: '2027-01-05' })).toEqual({
      ...{ kind: 'FIXED_AMOUNT', amount: '5000', frequency: 'MONTHLY', retries: 3 },
      ...{ starts_on: '05-09-2026', ends_on: '05-01-2027' },
      target: { type: 'DEPOSIT_ACCOUNT', account_id: ACCOUNT, obligation: null, signed_by: [] },
    });
    expect(sent({ target: 'OBLIGATION' }).target).toEqual({
      ...{ type: 'OBLIGATION', account_id: null, obligation: 'FEE', signed_by: [] },
    });
    expect(sent({ target: 'OBLIGATION', owed: 'ALL' }).target.obligation).toBeNull();
    expect(sent({ target: 'PAYOUT' }).target).toEqual({
      ...{ type: 'PAYOUT', account_id: null, obligation: null, signed_by: [SIGNER] },
    });
  });
});
