import { describe, expect, it } from 'vitest';
import type { ExchangeRate } from './rate-contract';
import {
  approveRateDescription,
  canProposeRates,
  canReadRates,
  personLabel,
  proposeCorrectionHref,
  openRateDecisions,
  rateText,
  rateTitle,
  ratesForDayHref,
} from './rate-rules';

const ME = 'd1000000-0000-4000-8000-000000000001';
const OTHER = 'd1000000-0000-4000-8000-000000000002';

const RATE: ExchangeRate = {
  id: 'ea000000-0000-4000-8000-000000000001',
  currencyCode: 'USD',
  functionalCurrencyCode: 'KES',
  rateType: 'DAILY',
  rateDate: '04-09-2026',
  rate: '129.5000000000',
  status: 'PENDING',
  proposedBy: OTHER,
  proposedAt: '2026-09-04T06:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
};

const wide = (permissions: readonly string[]) => ({ permissions, tenantPermissions: permissions });
const APPROVER = wide(['exchange_rate.view', 'exchange_rate.approve']);
const PROPOSER = wide(['exchange_rate.view', 'exchange_rate.propose']);

describe('rateText', () => {
  it('always says which way the rate reads, and drops only trailing zeros', () => {
    expect(rateText(RATE)).toBe('129.5 KES per 1 USD');
    expect(rateText({ ...RATE, currencyCode: 'UGX', rate: '0.0352000000' })).toBe(
      '0.0352 KES per 1 UGX',
    );
    expect(rateText({ ...RATE, rate: '1234567890.1234567891' })).toBe(
      '1234567890.1234567891 KES per 1 USD',
    );
  });
});

describe('rateTitle', () => {
  it('names the currency, the type and the day', () => {
    expect(rateTitle(RATE)).toBe('USD daily rate for Fri, 4 Sep 2026');
    expect(rateTitle({ ...RATE, rateType: 'CLOSING' })).toBe(
      'USD closing rate for Fri, 4 Sep 2026',
    );
  });
});

describe('permissions', () => {
  it('reads and proposes on tenant-wide grants only', () => {
    expect(canReadRates(wide(['exchange_rate.view']))).toBe(true);
    expect(
      canReadRates({
        permissions: ['exchange_rate.view'],
        tenantPermissions: [],
        branchPermissions: { 'exchange_rate.view': ['b-1'] },
      }),
    ).toBe(false);
    expect(canProposeRates(PROPOSER)).toBe(true);
    // The platform needs the view as well as the act.
    expect(canProposeRates(wide(['exchange_rate.propose']))).toBe(false);
  });
});

describe('openRateDecisions', () => {
  const NOTE = 'You proposed this rate, so someone else must approve or reject it.';
  const mine = { ...RATE, proposedBy: ME };

  it('opens approve and reject to a second person', () => {
    expect(openRateDecisions(RATE, ME, APPROVER)).toEqual({ open: ['approve', 'reject'] });
  });

  it('never lets the proposer decide, and opens withdraw to them with the reason', () => {
    const both = wide(['exchange_rate.view', 'exchange_rate.propose', 'exchange_rate.approve']);
    expect(openRateDecisions(mine, ME, both)).toEqual({ open: ['withdraw'], note: NOTE });
    // A proposer who has since lost the propose code can't withdraw either.
    expect(openRateDecisions(mine, ME, APPROVER)).toEqual({ open: [], note: NOTE });
  });

  it('opens withdraw to the proposer alone, and says nothing to a reader', () => {
    expect(openRateDecisions(RATE, ME, PROPOSER)).toEqual({ open: [] });
    expect(openRateDecisions(mine, ME, PROPOSER)).toEqual({ open: ['withdraw'], note: NOTE });
    expect(openRateDecisions(mine, ME, wide(['exchange_rate.view']))).toEqual({ open: [] });
  });

  it.each(['APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'])('opens nothing on %s', (status) => {
    expect(openRateDecisions({ ...RATE, status }, ME, APPROVER)).toEqual({ open: [] });
  });
});

describe('approveRateDescription', () => {
  it('names the rate it replaces', () => {
    const inForce = { ...RATE, rate: '129.2500000000', status: 'APPROVED' };
    expect(approveRateDescription(RATE, { known: true, rate: inForce })).toBe(
      "129.5 KES per 1 USD becomes the USD daily rate for Fri, 4 Sep 2026. It replaces the approved rate of 129.25 KES per 1 USD, which is then marked superseded. An approved rate can't be revoked, only replaced by a correction.",
    );
  });

  it('says so when there is no approved rate yet', () => {
    expect(approveRateDescription(RATE, { known: true, rate: null })).toContain(
      'There is no approved rate for that day yet.',
    );
  });

  it('says what would happen when the rate in force could not be read', () => {
    expect(approveRateDescription(RATE, { known: false })).toContain(
      'If that day already has an approved rate, this one replaces it.',
    );
  });
});

describe('links', () => {
  it('starts a correction with the currency, type and day filled in', () => {
    expect(proposeCorrectionHref(RATE)).toBe(
      '/accounting/exchange-rates/new?currency=USD&type=DAILY&date=2026-09-04',
    );
  });

  it('lists every rate for the same currency, type and day', () => {
    expect(ratesForDayHref(RATE)).toBe(
      '/accounting/exchange-rates?currency=USD&type=DAILY&from=2026-09-04&to=2026-09-04',
    );
  });
});

describe('personLabel', () => {
  it('says You, the name, or Another member, and never an id', () => {
    expect(personLabel(ME, ME, new Map())).toBe('You');
    expect(personLabel(OTHER, ME, new Map([[OTHER, 'Ola Approver']]))).toBe('Ola Approver');
    expect(personLabel(OTHER, ME, new Map())).toBe('Another member');
  });
});
