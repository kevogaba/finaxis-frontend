import { describe, expect, it } from 'vitest';
import { countBody, countedTotal, countSchema, lineAmount } from './count-form';

const notes = (...counts: string[]) =>
  ['1000', '500', '0.5'].map((value, index) => ({ value, count: counts[index] ?? '' }));
const problemsOf = (values: object, expected: string | null = '2500.50') => {
  const read = countSchema('KES', expected).safeParse({
    ...{ counts: [], total: '', reason: '' },
    ...values,
  });
  return read.success
    ? []
    : read.error.issues.map(({ path, message }) => [path.join('.'), message]);
};

describe('counting a till', () => {
  it('adds the notes and coins up as they are typed', () => {
    expect(Number(lineAmount('500', '3', 'KES'))).toBe(1500);
    expect(Number(lineAmount('500', 'x', 'KES'))).toBe(0);
    expect(Number(countedTotal({ counts: notes('2', '1', '1'), total: '' }, 'KES'))).toBe(2500.5);
    expect(countedTotal({ counts: [], total: '' }, 'KES')).toBeNull();
    expect(countedTotal({ counts: [], total: 'x' }, 'KES')).toBeNull();
  });

  it('asks why only when the count is different', () => {
    expect(problemsOf({ counts: notes('2', '1', '1') })).toEqual([]);
    expect(problemsOf({ counts: notes('2', '1') })).toEqual([
      ['reason', 'Say why the count is different.'],
    ]);
    expect(problemsOf({ counts: notes('2', '1'), reason: 'A coin fell.' })).toEqual([]);
    expect(problemsOf({ counts: notes('2', '1') }, null)).toEqual([]);
  });

  it('refuses what is not a whole number, at that note', () => {
    expect(problemsOf({ counts: notes('2.5', '1', '1') }, null)).toEqual([
      ['counts.0.count', 'Enter a whole number, or leave it empty.'],
    ]);
  });

  it('takes the total alone where no notes are listed', () => {
    expect(problemsOf({ total: '2500.5' })).toEqual([]);
    expect(problemsOf({ total: '' })).toEqual([
      ['total', 'Enter what you counted. Enter 0 for an empty till.'],
    ]);
    expect(problemsOf({ total: 'abc' })).toHaveLength(1);
  });

  it('sends only the notes that were there', () => {
    const body = (values: object) => countBody({ counts: [], total: '', reason: '', ...values });
    expect(body({ counts: notes('2', '0') })).toEqual({
      denominations: [{ value: '1000', count: 2 }],
      variance_reason: null,
    });
    expect(body({ total: '2500.5' }).denominations).toEqual([{ value: '2500.5', count: 1 }]);
    expect(body({ total: '0' }).denominations).toEqual([]);
  });
});
