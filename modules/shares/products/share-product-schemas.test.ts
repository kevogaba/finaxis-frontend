import { describe, expect, it } from 'vitest';
import type { ShareTerms } from './share-product-contract';
import {
  productFormSchema,
  termsBody,
  termsDefaults,
  termsFormSchema,
} from './share-product-schemas';

const SET = '5a000000-0000-4000-8000-000000000021';
const values = {
  effectiveFrom: '2027-01-01',
  parValue: '100',
  minimumPaid: '20000.50',
  transferable: 'true',
  seizableOnDefault: 'false',
  mappingSetId: SET,
  regulatorApprovalReference: '',
};
const messages = (schema: ReturnType<typeof termsFormSchema>, over: Partial<typeof values>) => {
  const parsed = schema.safeParse({ ...values, ...over });
  return parsed.success ? [] : parsed.error.issues.map(({ message }) => message);
};

describe('productFormSchema', () => {
  it('capitalises the code, and refuses one the platform would', () => {
    const typed = { name: ' Ordinary shares ', code: ' ordinary_1 ', shareClass: 'COMPULSORY' };
    expect(productFormSchema.parse(typed)).toEqual({
      name: 'Ordinary shares',
      code: 'ORDINARY_1',
      shareClass: 'COMPULSORY',
    });
    for (const code of ['1ST', 'A-B', '', 'A'.repeat(21)]) {
      expect(productFormSchema.safeParse({ ...typed, code }).success, code).toBe(false);
    }
    expect(productFormSchema.safeParse({ ...typed, shareClass: '' }).success).toBe(false);
  });
});

describe('termsFormSchema', () => {
  const kes = termsFormSchema('KES');

  it('takes amounts that fit the currency, and a minimum of zero', () => {
    expect(messages(kes, {})).toEqual([]);
    expect(messages(kes, { minimumPaid: '0' })).toEqual([]);
    expect(messages(kes, { parValue: '100.5000' })).toEqual([]);
    expect(messages(kes, { parValue: '100.505' })).toEqual(['Use at most 2 decimals for KES.']);
    expect(messages(termsFormSchema('UGX'), { minimumPaid: '20.5' })).toEqual([
      'UGX has no decimals. Enter a whole amount.',
    ]);
  });

  it('refuses a price of zero, and text that is no amount once', () => {
    expect(messages(kes, { parValue: '0.00' })).toEqual([
      'The price of a share is more than zero.',
    ]);
    for (const parValue of ['', '-5', '1,000', '1e3']) {
      expect(messages(kes, { parValue }), parValue).toEqual(['Enter an amount, such as 100.']);
    }
  });

  it('wants every choice made', () => {
    const over = { effectiveFrom: '', transferable: '', seizableOnDefault: '', mappingSetId: '' };
    expect(messages(kes, over)).toHaveLength(4);
  });
});

describe('termsBody', () => {
  it('never offers a refund, and leaves out a reference nobody typed', () => {
    const body = termsBody(termsFormSchema('KES').parse(values));
    expect(body).toEqual({
      effective_from: '01-01-2027',
      par_value: '100',
      minimum_paid: '20000.50',
      transferable: true,
      refund_rule: 'NEVER',
      seizable_on_default: false,
      mapping_set_id: SET,
    });
    const referenced = termsFormSchema('KES').parse({
      ...values,
      regulatorApprovalReference: ' REG/1 ',
    });
    expect(termsBody(referenced)).toMatchObject({ regulator_approval_reference: 'REG/1' });
  });
});

describe('termsDefaults', () => {
  const approved = {
    parValue: '100.00',
    minimumPaid: '20000.00',
    transferable: false,
    seizableOnDefault: true,
    mappingSetId: SET,
    regulatorApprovalReference: 'REG/1',
  } as ShareTerms;

  it('starts from the approved terms, without the start date or the reference', () => {
    expect(termsDefaults(approved, [SET])).toEqual({
      effectiveFrom: '',
      parValue: '100',
      minimumPaid: '20000',
      transferable: 'false',
      seizableOnDefault: 'true',
      mappingSetId: SET,
      regulatorApprovalReference: '',
    });
  });

  it('asks again for a set that is no longer offered, and starts empty without terms', () => {
    expect(termsDefaults(approved, []).mappingSetId).toBe('');
    expect(new Set(Object.values(termsDefaults(null, [SET])))).toEqual(new Set(['']));
  });
});
