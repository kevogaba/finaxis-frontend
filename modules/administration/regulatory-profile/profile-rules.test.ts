import { describe, expect, it } from 'vitest';
import type { RegulatoryParameter } from './profile-contract';
import {
  formatParameterValue,
  languageLabel,
  languageName,
  marketName,
  parameterLabel,
  sortedParameters,
  versionEndLabel,
} from './profile-rules';

describe('parameterLabel', () => {
  it('humanizes a catalogue key into a sentence, never a lookup by country', () => {
    expect(parameterLabel('min_core_capital_to_total_assets_pct')).toBe(
      'Min core capital to total assets pct',
    );
    expect(parameterLabel('default_language')).toBe('Default language');
  });
});

describe('formatParameterValue', () => {
  it('reads a boolean as Yes or No and an absent value as Not set', () => {
    expect(formatParameterValue(true, 'BOOLEAN')).toBe('Yes');
    expect(formatParameterValue(false, 'BOOLEAN')).toBe('No');
    expect(formatParameterValue(null, 'TEXT')).toBe('Not set');
  });

  it('joins an array with commas and writes an object as compact JSON', () => {
    expect(formatParameterValue(['en', 'sw'], 'LANGUAGE_LIST')).toBe('en, sw');
    expect(formatParameterValue(['SATURDAY', 'SUNDAY'], 'ENUM')).toBe('SATURDAY, SUNDAY');
  });

  it('reads an empty list as None, never as a blank cell', () => {
    expect(formatParameterValue([], 'LANGUAGE_LIST')).toBe('None');
  });

  it('formats a MONEY value from its decimal string with the currency code, never as a Number', () => {
    expect(
      formatParameterValue({ amount: '5000000', currency: 'KES' }, 'MONEY').replace('\u00a0', ' '),
    ).toBe('KES 5,000,000.00');
    expect(
      formatParameterValue({ amount: '12345678901234567890.5', currency: 'KES' }, 'MONEY').replace(
        '\u00a0',
        ' ',
      ),
    ).toBe('KES 12,345,678,901,234,567,890.50');
  });

  it('falls back to compact JSON for a MONEY value it cannot read as an amount', () => {
    expect(formatParameterValue({ amount: 'five', currency: 'KES' }, 'MONEY')).toBe(
      '{"amount":"five","currency":"KES"}',
    );
    expect(formatParameterValue({ amount: '5' }, 'MONEY')).toBe('{"amount":"5"}');
  });

  it('adds a percent sign to a PERCENT value and shows any other text as it is', () => {
    expect(formatParameterValue('8', 'PERCENT')).toBe('8%');
    expect(formatParameterValue(8, 'PERCENT')).toBe('8%');
    expect(formatParameterValue('en', 'LANGUAGE')).toBe('en');
    expect(formatParameterValue('KES', 'CURRENCY')).toBe('KES');
  });
});

describe('languageName and languageLabel', () => {
  it('names a language in English, so sw reads Swahili', () => {
    expect(languageName('sw')).toBe('Swahili');
    expect(languageName('en')).toBe('English');
  });

  it('shows a malformed language code as it is, never throws a RangeError', () => {
    expect(languageName('en_US!')).toBe('en_US!');
    expect(languageLabel('e', 'en')).toBe('e');
  });

  it('marks the default language and only the default', () => {
    expect(languageLabel('en', 'en')).toBe('English (default)');
    expect(languageLabel('sw', 'en')).toBe('Swahili');
  });
});

describe('marketName', () => {
  it('names a market in English, and shows a malformed code as it is', () => {
    expect(marketName('KE')).toBe('Kenya');
    expect(marketName('K1')).toBe('K1');
    expect(marketName('KENYA!')).toBe('KENYA!');
  });
});

describe('versionEndLabel', () => {
  it('reads an open version as Open and a closed one as its last day', () => {
    expect(versionEndLabel(null)).toBe('Open');
    expect(versionEndLabel('31-12-2026')).toBe('31 Dec 2026');
  });
});

describe('sortedParameters', () => {
  it('lists the parameters in key order without changing the input', () => {
    const input: RegulatoryParameter[] = [
      { key: 'min_liquidity_ratio_pct', valueType: 'PERCENT', value: '10', sourceCitation: 'a' },
      { key: 'default_language', valueType: 'LANGUAGE', value: 'en', sourceCitation: 'b' },
      { key: 'market_currency', valueType: 'CURRENCY', value: 'KES', sourceCitation: 'c' },
    ];

    expect(sortedParameters(input).map((parameter) => parameter.key)).toEqual([
      'default_language',
      'market_currency',
      'min_liquidity_ratio_pct',
    ]);
    expect(input[0]?.key).toBe('min_liquidity_ratio_pct');
  });
});
