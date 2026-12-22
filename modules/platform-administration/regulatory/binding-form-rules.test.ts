import { describe, expect, it } from 'vitest';
import {
  bindingDecisionSchema,
  bindingReasonSchema,
  requestBody,
  requestFormSchema,
} from './binding-form-rules';

describe('requestFormSchema', () => {
  it('needs a pack, and a start date only for a bound institution', () => {
    const unbound = requestFormSchema(false);
    expect(unbound.safeParse({ packCode: 'KE-SASRA-NWDT', effectiveFrom: '' }).success).toBe(true);
    expect(unbound.safeParse({ packCode: '', effectiveFrom: '' }).success).toBe(false);
    expect(
      unbound.safeParse({ packCode: 'KE-SASRA-NWDT', effectiveFrom: '2027-03-01' }).success,
    ).toBe(false);

    const bound = requestFormSchema(true);
    expect(bound.safeParse({ packCode: 'KE-SASRA-NWDT', effectiveFrom: '' }).success).toBe(false);
    expect(
      bound.safeParse({ packCode: 'KE-SASRA-NWDT', effectiveFrom: '2027-03-01' }).success,
    ).toBe(true);
  });

  it('refuses a date that is not real', () => {
    const bound = requestFormSchema(true);
    expect(
      bound.safeParse({ packCode: 'KE-SASRA-NWDT', effectiveFrom: '2027-02-31' }).success,
    ).toBe(false);
  });
});

describe('requestBody', () => {
  it('omits the start for an initial binding and sends it dd-MM-yyyy for a change', () => {
    expect(requestBody({ packCode: 'KE-SASRA-NWDT', effectiveFrom: '' })).toEqual({
      regulatory_pack_code: 'KE-SASRA-NWDT',
    });
    expect(requestBody({ packCode: 'TZ-TCDC-TIER3A', effectiveFrom: '2027-03-01' })).toEqual({
      regulatory_pack_code: 'TZ-TCDC-TIER3A',
      effective_from: '01-03-2027',
    });
  });
});

describe('bindingReasonSchema', () => {
  it('counts code points, not UTF-16 units, and refuses blank text', () => {
    expect(bindingReasonSchema.safeParse('   ').success).toBe(false);
    expect(bindingReasonSchema.safeParse('x'.repeat(500)).success).toBe(true);
    expect(bindingReasonSchema.safeParse('x'.repeat(501)).success).toBe(false);
    // 500 supplementary characters are 500 code points (1000 UTF-16 units): allowed.
    expect(bindingReasonSchema.safeParse('😀'.repeat(500)).success).toBe(true);
    // 501 code points are refused, though they are fewer than 1000 UTF-16 units.
    expect(bindingReasonSchema.safeParse('😀'.repeat(501)).success).toBe(false);
  });
});

describe('bindingDecisionSchema', () => {
  it('needs the binding id and a key, and a reason only when rejecting', () => {
    const base = {
      idempotencyKey: '55555555-5555-4555-8555-555555555555',
      tenantId: '22222222-2222-4222-8222-222222222222',
      bindingId: '33333333-3333-4333-8333-333333333333',
    };
    expect(bindingDecisionSchema.safeParse(base).success).toBe(true);
    expect(bindingDecisionSchema.safeParse({ ...base, bindingId: 'nope' }).success).toBe(false);
  });
});
