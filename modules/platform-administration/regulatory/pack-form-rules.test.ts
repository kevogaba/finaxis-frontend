import { describe, expect, it } from 'vitest';
import {
  amendFormSchema,
  applyTypeChoice,
  blankRow,
  citationToSend,
  codePoints,
  encodeValue,
  isReadOnlyRow,
  packReasonSchema,
  PARAMETERS_MAX,
  proposeBody,
  proposeFormSchema,
  rowFromParameter,
  typeChoiceOf,
  wireParameters,
  wireToIsoDate,
  type ParameterRow,
} from './pack-form-rules';

const row = (overrides: Partial<ParameterRow>): ParameterRow => ({ ...blankRow(), ...overrides });

describe('rowFromParameter', () => {
  it('reads a money value into its amount and currency, and keeps the stored JSON as read', () => {
    const parameter = rowFromParameter({
      key: 'min_capital',
      valueType: 'MONEY',
      value: { amount: '2000000', currency: 'TZS' },
      sourceCitation: 'GN 675 of 2019, reg 11(1)(a)',
    });

    expect(parameter.valueText).toBe('2000000');
    expect(parameter.currency).toBe('TZS');
    expect(parameter.read?.value).toBe('{"amount":"2000000","currency":"TZS"}');
  });

  it('joins a language list with commas and an enum list the same way', () => {
    expect(
      rowFromParameter({
        key: 'languages',
        valueType: 'LANGUAGE_LIST',
        value: ['en', 'sw'],
        sourceCitation: 'c',
      }).valueText,
    ).toBe('en, sw');
    const weekend = rowFromParameter({
      key: 'weekend',
      valueType: 'ENUM',
      value: ['SATURDAY', 'SUNDAY'],
      sourceCitation: 'c',
    });
    expect(weekend.valueText).toBe('SATURDAY, SUNDAY');
    expect(weekend.enumList).toBe(true);
    expect(typeChoiceOf(weekend)).toBe('ENUM_LIST');
  });

  it('keeps a decimal string as the text it was stored as', () => {
    expect(
      rowFromParameter({
        key: 'ratio',
        valueType: 'PERCENT',
        value: '12.5000',
        sourceCitation: 'c',
      }).valueText,
    ).toBe('12.5000');
  });
});

describe('encodeValue', () => {
  it('sends an untouched row exactly as it was read', () => {
    const parameter = rowFromParameter({
      key: 'ratio',
      valueType: 'PERCENT',
      value: '12.5000',
      sourceCitation: 'c',
    });

    expect(encodeValue(parameter)).toEqual({ ok: true, value: '12.5000' });
  });

  it('sends the edited text once the value changes', () => {
    const parameter = rowFromParameter({
      key: 'ratio',
      valueType: 'PERCENT',
      value: '12.5000',
      sourceCitation: 'c',
    });

    expect(encodeValue({ ...parameter, valueText: '15' })).toEqual({ ok: true, value: '15' });
  });

  it('keeps an INTEGER as a JSON number and a decimal as a string', () => {
    expect(encodeValue(row({ valueType: 'INTEGER', valueText: '-42' }))).toEqual({
      ok: true,
      value: -42,
    });
    expect(encodeValue(row({ valueType: 'DECIMAL', valueText: '0.25' }))).toEqual({
      ok: true,
      value: '0.25',
    });
  });

  it('refuses an integer longer than the platform accepts', () => {
    expect(encodeValue(row({ valueType: 'INTEGER', valueText: '1234567890123456' })).ok).toBe(
      false,
    );
  });

  it('builds a money object from the amount and the currency', () => {
    expect(encodeValue(row({ valueType: 'MONEY', valueText: '1500000', currency: 'KES' }))).toEqual(
      {
        ok: true,
        value: { amount: '1500000', currency: 'KES' },
      },
    );
    expect(encodeValue(row({ valueType: 'MONEY', valueText: '1500000', currency: 'kes' })).ok).toBe(
      false,
    );
  });

  it('reads booleans only as true or false', () => {
    expect(encodeValue(row({ valueType: 'BOOLEAN', valueText: 'true' }))).toEqual({
      ok: true,
      value: true,
    });
    expect(encodeValue(row({ valueType: 'BOOLEAN', valueText: 'yes' })).ok).toBe(false);
  });

  it('splits a list on commas for LANGUAGE_LIST', () => {
    expect(encodeValue(row({ valueType: 'LANGUAGE_LIST', valueText: 'en, sw' }))).toEqual({
      ok: true,
      value: ['en', 'sw'],
    });
  });

  it('sends a one-of-a-set ENUM as a string, and refuses a comma in it', () => {
    expect(encodeValue(row({ valueType: 'ENUM', valueText: 'SATURDAY' }))).toEqual({
      ok: true,
      value: 'SATURDAY',
    });
    const comma = encodeValue(row({ valueType: 'ENUM', valueText: 'SATURDAY, SUNDAY' }));
    expect(comma.ok).toBe(false);
    if (!comma.ok) expect(comma.field).toBe('valueText');
  });

  it('sends a several-of-a-set ENUM as an array, even with one member or none', () => {
    const list = { valueType: 'ENUM', enumList: true } as const;
    expect(encodeValue(row({ ...list, valueText: 'SATURDAY, SUNDAY' }))).toEqual({
      ok: true,
      value: ['SATURDAY', 'SUNDAY'],
    });
    expect(encodeValue(row({ ...list, valueText: 'SUNDAY' }))).toEqual({
      ok: true,
      value: ['SUNDAY'],
    });
    expect(encodeValue(row({ ...list, valueText: '' }))).toEqual({ ok: true, value: [] });
  });

  it('refuses a repeated member of a several-of-a-set ENUM', () => {
    const repeated = encodeValue(
      row({ valueType: 'ENUM', enumList: true, valueText: 'SUNDAY, SUNDAY' }),
    );
    expect(repeated.ok).toBe(false);
  });

  it('keeps a stored one-member list an array when it is read and sent untouched', () => {
    const stored = rowFromParameter({
      key: 'weekend_days',
      valueType: 'ENUM',
      value: ['SUNDAY'],
      sourceCitation: 'ADR 0060 Q16',
    });
    expect(stored.enumList).toBe(true);
    expect(encodeValue(stored)).toEqual({ ok: true, value: ['SUNDAY'] });
  });

  it('refuses a malformed month and day, language and currency', () => {
    expect(encodeValue(row({ valueType: 'MONTH_DAY', valueText: '1-7' })).ok).toBe(false);
    expect(encodeValue(row({ valueType: 'LANGUAGE', valueText: 'EN' })).ok).toBe(false);
    expect(encodeValue(row({ valueType: 'CURRENCY', valueText: 'KE' })).ok).toBe(false);
  });
});

describe('wireParameters', () => {
  it('sends each row with its key, type, encoded value and citation', () => {
    const wire = wireParameters([
      row({
        key: ' min_ratio ',
        valueType: 'PERCENT',
        valueText: '15',
        sourceCitation: ' GN 675 ',
      }),
    ]);

    expect(wire).toEqual([
      { parameter_key: 'min_ratio', value_type: 'PERCENT', value: '15', source_citation: 'GN 675' },
    ]);
  });
});

describe('proposeFormSchema', () => {
  const valid = {
    effectiveFrom: '2027-01-01',
    changeSummary: 'Liquidity ratio update',
    parameters: [
      row({ key: 'min_ratio', valueType: 'PERCENT', valueText: '15', sourceCitation: 'GN 675' }),
    ],
  };

  it('accepts a complete proposal', () => {
    expect(proposeFormSchema.safeParse(valid).success).toBe(true);
  });

  it('refuses a missing start date and a blank summary', () => {
    expect(proposeFormSchema.safeParse({ ...valid, effectiveFrom: '' }).success).toBe(false);
    expect(proposeFormSchema.safeParse({ ...valid, changeSummary: '   ' }).success).toBe(false);
  });

  it('refuses an empty set, more than the maximum, and a repeated key', () => {
    expect(proposeFormSchema.safeParse({ ...valid, parameters: [] }).success).toBe(false);
    const many = Array.from({ length: PARAMETERS_MAX + 1 }, (_, index) =>
      row({ key: `k_${index}`, valueType: 'BOOLEAN', valueText: 'true', sourceCitation: 'c' }),
    );
    expect(proposeFormSchema.safeParse({ ...valid, parameters: many }).success).toBe(false);
    const repeated = [valid.parameters[0], valid.parameters[0]];
    const result = proposeFormSchema.safeParse({ ...valid, parameters: repeated });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['parameters', 1, 'key']);
  });

  it('names the row whose value does not fit its type', () => {
    const result = proposeFormSchema.safeParse({
      ...valid,
      parameters: [
        row({
          key: 'min_ratio',
          valueType: 'PERCENT',
          valueText: 'fifteen',
          sourceCitation: 'GN 675',
        }),
      ],
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['parameters', 0, 'valueText']);
  });

  it('keeps a key of up to 100 characters and refuses a longer one', () => {
    const longKey = 'k'.repeat(101);
    expect(
      proposeFormSchema.safeParse({
        ...valid,
        parameters: [
          row({ key: longKey, valueType: 'BOOLEAN', valueText: 'true', sourceCitation: 'c' }),
        ],
      }).success,
    ).toBe(false);
  });
});

describe('amendFormSchema', () => {
  it('accepts a set with no start date or summary', () => {
    const parameters = [
      row({ key: 'min_ratio', valueType: 'PERCENT', valueText: '15', sourceCitation: 'GN 675' }),
    ];

    expect(amendFormSchema.safeParse({ parameters }).success).toBe(true);
  });
});

describe('packReasonSchema', () => {
  it('trims a reason and counts code points, not UTF-16 units', () => {
    expect(packReasonSchema.parse('  needs a source  ')).toBe('needs a source');
    expect(packReasonSchema.safeParse('   ').success).toBe(false);
    expect(packReasonSchema.safeParse('a'.repeat(500)).success).toBe(true);
    expect(packReasonSchema.safeParse('a'.repeat(501)).success).toBe(false);
    expect(codePoints('😀'.repeat(500))).toBe(500);
    expect(packReasonSchema.safeParse('😀'.repeat(500)).success).toBe(true);
  });
});

describe('proposeBody and wireToIsoDate', () => {
  it('sends the start as dd-MM-yyyy and reads a wire date back as ISO', () => {
    expect(
      proposeBody({ effectiveFrom: '2027-01-01', changeSummary: 'x', parameters: [] }),
    ).toEqual({
      effective_from: '01-01-2027',
      change_summary: 'x',
      parameters: [],
    });
    expect(wireToIsoDate('31-12-2026')).toBe('2026-12-31');
  });
});

describe('type choices', () => {
  it('clears the value when a row changes to or from BOOLEAN', () => {
    const decimal = row({ valueType: 'DECIMAL', valueText: '12.5' });
    expect(applyTypeChoice(decimal, 'BOOLEAN')).toEqual({
      valueType: 'BOOLEAN',
      enumList: false,
      valueText: '',
    });

    const yes = row({ valueType: 'BOOLEAN', valueText: 'true' });
    expect(applyTypeChoice(yes, 'PERCENT').valueText).toBe('');
  });

  it('keeps the value when the type changes between two non-boolean types', () => {
    const decimal = row({ valueType: 'DECIMAL', valueText: '12.5' });
    expect(applyTypeChoice(decimal, 'PERCENT').valueText).toBe('12.5');
  });

  it('maps the several-of-a-set choice to an ENUM with the list flag', () => {
    expect(applyTypeChoice(row({ valueType: 'ENUM' }), 'ENUM_LIST')).toEqual({
      valueType: 'ENUM',
      enumList: true,
      valueText: '',
    });
    expect(typeChoiceOf({ valueType: 'ENUM', enumList: false })).toBe('ENUM');
  });

  it('encodes a BOOLEAN row as a JSON boolean', () => {
    expect(encodeValue(row({ valueType: 'BOOLEAN', valueText: 'false' }))).toEqual({
      ok: true,
      value: false,
    });
  });
});

describe('an unknown stored value type', () => {
  const stored = rowFromParameter({
    key: 'future_parameter',
    valueType: 'RATIO_V2',
    value: { numerator: 3 },
    sourceCitation: 'GN 1 of 2030',
  });

  it('is carried through unchanged and read-only', () => {
    expect(stored.valueType).toBe('RATIO_V2');
    expect(isReadOnlyRow(stored)).toBe(true);
    expect(stored.valueText).toBe('{"numerator":3}');
  });

  it('is sent back exactly as it was read, never rewritten to DECIMAL', () => {
    expect(encodeValue(stored)).toEqual({ ok: true, value: { numerator: 3 } });
    expect(wireParameters([stored])[0]).toMatchObject({
      value_type: 'RATIO_V2',
      value: { numerator: 3 },
    });
  });

  it('refuses a change to its value', () => {
    expect(encodeValue({ ...stored, valueText: '{"numerator":4}' }).ok).toBe(false);
  });
});

describe('citations and lengths', () => {
  it('sends an untouched citation exactly as it was read, with its spaces', () => {
    const stored = rowFromParameter({
      key: 'ratio',
      valueType: 'PERCENT',
      value: '15',
      sourceCitation: ' GN 675 of 2019 ',
    });
    expect(citationToSend(stored)).toBe(' GN 675 of 2019 ');
    expect(citationToSend({ ...stored, sourceCitation: ' GN 676 ' })).toBe('GN 676');
  });

  it('counts a key in UTF-16 units, as the platform DTO does', () => {
    const fifty = '😀'.repeat(50); // 100 UTF-16 units
    const fiftyOne = '😀'.repeat(51); // 102 UTF-16 units
    const keyed = (key: string) =>
      proposeFormSchema.safeParse({
        effectiveFrom: '2027-01-01',
        changeSummary: 'x',
        parameters: [row({ key, valueType: 'BOOLEAN', valueText: 'true', sourceCitation: 'c' })],
      });
    expect(keyed(fifty).success).toBe(true);
    expect(keyed(fiftyOne).success).toBe(false);
  });

  it('accepts exactly 100 rows', () => {
    const hundred = Array.from({ length: PARAMETERS_MAX }, (_, index) =>
      row({ key: `k_${index}`, valueType: 'BOOLEAN', valueText: 'true', sourceCitation: 'c' }),
    );
    expect(
      proposeFormSchema.safeParse({
        effectiveFrom: '2027-01-01',
        changeSummary: 'x',
        parameters: hundred,
      }).success,
    ).toBe(true);
  });

  it('puts a currency error on the currency field, not the value', () => {
    const result = proposeFormSchema.safeParse({
      effectiveFrom: '2027-01-01',
      changeSummary: 'x',
      parameters: [
        row({
          key: 'min_capital',
          valueType: 'MONEY',
          valueText: '5',
          currency: 'KE',
          sourceCitation: 'c',
        }),
      ],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['parameters', 0, 'currency']);
  });
});
