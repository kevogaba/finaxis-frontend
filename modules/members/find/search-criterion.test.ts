import { describe, expect, it } from 'vitest';
import { PHONE_INVALID } from '@/lib/phone';
import { searchBody, searchFormSchema, type SearchFormValues } from './search-criterion';

const values = (over: Partial<SearchFormValues>): SearchFormValues => ({
  by: 'name',
  identifierType: 'NATIONAL_ID',
  value: 'Sample',
  ...over,
});
const messageFor = (over: Partial<SearchFormValues>) =>
  searchFormSchema.safeParse(values(over)).error?.issues.map((issue) => issue.message);

describe('searchFormSchema', () => {
  it('accepts one whole criterion of each kind', () => {
    for (const by of ['name', 'number', 'identifier'] as const) {
      expect(searchFormSchema.safeParse(values({ by })).success).toBe(true);
    }
  });

  it('asks for at least three characters of a name, spaces around it not counted', () => {
    expect(messageFor({ value: ' ab ' })).toEqual(['Enter at least 3 characters of the name.']);
    // Three characters outside the basic plane are six UTF-16 units; two are not three characters.
    expect(messageFor({ value: '𞤀𞤁' })).toEqual(['Enter at least 3 characters of the name.']);
    expect(searchFormSchema.safeParse(values({ value: ' abc ' })).success).toBe(true);
  });

  it('asks for a value, in the words of what is searched', () => {
    expect(messageFor({ by: 'number', value: ' ' })).toEqual(['Enter the whole member number.']);
    expect(messageFor({ by: 'identifier', value: '' })).toEqual([
      'Enter the whole number or address.',
    ]);
  });

  it('holds each value to the platform’s length', () => {
    expect(messageFor({ value: 'a'.repeat(201) })).toEqual(['Use at most 200 characters.']);
    expect(messageFor({ by: 'number', value: 'a'.repeat(101) })).toEqual([
      'Use at most 100 characters.',
    ]);
    expect(messageFor({ by: 'identifier', value: 'a'.repeat(255) })).toEqual([
      'Use at most 254 characters.',
    ]);
  });
});

describe('a search by phone number', () => {
  const issues = (value: string) =>
    searchFormSchema
      .safeParse(values({ by: 'identifier', identifierType: 'PHONE', value }))
      .error?.issues.map(({ message }) => message) ?? [];

  it('takes any number the platform could hold, and nothing else', () => {
    expect(issues('+254700000101')).toEqual([]);
    // Of a Kenyan length, which is all the platform checks, though no Kenyan number starts with 3.
    expect(issues('+254312000140')).toEqual([]);
    expect(issues('+254 12')).toEqual([PHONE_INVALID]);
  });
});

describe('searchBody', () => {
  it('names exactly one criterion', () => {
    expect(searchBody(values({ value: ' Sample ' }))).toEqual({ name: 'Sample' });
    expect(searchBody(values({ by: 'number', value: ' GF-000001 ' }))).toEqual({
      member_number: 'GF-000001',
    });
    expect(
      searchBody(values({ by: 'identifier', identifierType: 'PHONE', value: '+254700000101' })),
    ).toEqual({ identifier: { identifier_type: 'PHONE', value: '+254700000101' } });
  });
});
