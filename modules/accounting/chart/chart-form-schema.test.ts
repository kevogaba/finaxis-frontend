import { describe, expect, it } from 'vitest';
import { accountEditFormSchema, accountEditSchema, accountFormSchema } from './chart-form-schema';

// The form's values as the browser sends them: text as strings, a checked box as 'on'.
const draft = {
  code: '1000.01',
  name: 'Cash at bank',
  accountClass: 'ASSET',
  usage: 'POSTABLE',
  parentAccountId: '',
  description: '',
  manualPostingAllowed: 'on',
  controlSubledgerKind: '',
  currencyCode: '',
  designation: '',
  balanceWatch: '',
  isMonetary: 'true',
};

describe('accountFormSchema', () => {
  it('accepts a draft whose optional fields are blank', () => {
    const parsed = accountFormSchema.safeParse(draft);
    expect(parsed.success).toBe(true);
  });

  it('trims the name and reads a checked box as true and an absent one as undefined', () => {
    const parsed = accountFormSchema.parse({ ...draft, name: '  Cash  ' });
    expect(parsed.name).toBe('Cash');
    expect(parsed.manualPostingAllowed).toBe(true);
    expect(parsed.isControlAccount).toBeUndefined();
    expect(accountFormSchema.parse({ ...draft, isMonetary: 'false' }).isMonetary).toBe(false);
  });

  it('accepts dots, underscores and hyphens in a code of 1 to 32 characters', () => {
    expect(accountFormSchema.safeParse({ ...draft, code: 'A.b_c-9' }).success).toBe(true);
    expect(accountFormSchema.safeParse({ ...draft, code: 'X'.repeat(32) }).success).toBe(true);
  });

  it('refuses a blank code, a code with a space, and one over 32 characters', () => {
    for (const code of ['', 'A B', 'X'.repeat(33)]) {
      expect(accountFormSchema.safeParse({ ...draft, code }).success).toBe(false);
    }
  });

  it('refuses a blank name and one over 200 characters', () => {
    expect(accountFormSchema.safeParse({ ...draft, name: '   ' }).success).toBe(false);
    expect(accountFormSchema.safeParse({ ...draft, name: 'N'.repeat(201) }).success).toBe(false);
  });

  it('caps the description at 1000 characters', () => {
    expect(accountFormSchema.safeParse({ ...draft, description: 'd'.repeat(1000) }).success).toBe(
      true,
    );
    expect(accountFormSchema.safeParse({ ...draft, description: 'd'.repeat(1001) }).success).toBe(
      false,
    );
  });

  it('accepts only the contract class and usage values', () => {
    expect(accountFormSchema.safeParse({ ...draft, accountClass: 'CASH' }).success).toBe(false);
    expect(accountFormSchema.safeParse({ ...draft, usage: 'HEAD' }).success).toBe(false);
    expect(accountFormSchema.safeParse({ ...draft, accountClass: 'EXPENSE' }).success).toBe(true);
  });

  it('accepts a parent only as a uuid or blank', () => {
    const parent = '0c000000-0000-4000-8000-000000000001';
    expect(accountFormSchema.safeParse({ ...draft, parentAccountId: parent }).success).toBe(true);
    expect(accountFormSchema.safeParse({ ...draft, parentAccountId: 'not-a-uuid' }).success).toBe(
      false,
    );
  });

  it('accepts a three-letter upper-case currency or none', () => {
    expect(accountFormSchema.safeParse({ ...draft, currencyCode: 'USD' }).success).toBe(true);
    expect(accountFormSchema.safeParse({ ...draft, currencyCode: '' }).success).toBe(true);
    expect(accountFormSchema.parse({ ...draft, currencyCode: ' usd ' }).currencyCode).toBe('USD');
    expect(accountFormSchema.safeParse({ ...draft, currencyCode: 'US' }).success).toBe(false);
  });

  it('accepts only the contract designation and sub-ledger kind values', () => {
    expect(accountFormSchema.safeParse({ ...draft, designation: 'FX_ROUNDING' }).success).toBe(
      true,
    );
    expect(accountFormSchema.safeParse({ ...draft, designation: 'OTHER' }).success).toBe(false);
    expect(
      accountFormSchema.safeParse({ ...draft, controlSubledgerKind: 'TELLER_CASH' }).success,
    ).toBe(true);
    expect(accountFormSchema.safeParse({ ...draft, controlSubledgerKind: 'CASH' }).success).toBe(
      false,
    );
  });
});

describe('reference codes the table does not list', () => {
  const unknown = {
    ...draft,
    accountClass: 'NEW_CLASS',
    usage: 'SUSPENSE_LEDGER',
    designation: 'NEW_DESIGNATION',
    balanceWatch: 'NEW_WATCH',
    controlSubledgerKind: 'NEW_KIND',
  };

  it('keeps them on edit, so saving other fields still works', () => {
    expect(accountEditFormSchema.safeParse(unknown).success).toBe(true);
    expect(accountEditSchema.safeParse({ usage: 'SUSPENSE_LEDGER' }).success).toBe(true);
  });

  it('still refuses them on create, where the form offers only the listed codes', () => {
    expect(accountFormSchema.safeParse(unknown).success).toBe(false);
  });
});

describe('accountEditSchema', () => {
  it('takes only the fields that changed, and no class or contra flag (the platform does not amend them)', () => {
    expect(accountEditSchema.parse({ name: 'Cash' })).toEqual({ name: 'Cash' });
    expect(accountEditSchema.parse({ accountClass: 'ASSET', name: 'Cash' })).toEqual({
      name: 'Cash',
    });
  });

  it('refuses a blank currency, which the platform cannot clear', () => {
    expect(accountEditSchema.safeParse({ currencyCode: '' }).success).toBe(false);
    expect(accountEditSchema.safeParse({ currencyCode: 'KES' }).success).toBe(true);
    expect(accountEditSchema.parse({ currencyCode: 'kes' })).toEqual({ currencyCode: 'KES' });
  });
});
