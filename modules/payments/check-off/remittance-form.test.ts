import { describe, expect, it } from 'vitest';
import { gapOf, joinBody, joinSchemaFor, readPeopleList, TOO_MANY_PEOPLE } from './remittance-form';

const PAYMENT = '5f000000-0000-4000-8000-000000000451';

describe('readPeopleList', () => {
  it('reads what a spreadsheet pastes, a CSV file and a typed list', () => {
    expect(
      readPeopleList('Payroll no\tAmount\nTF/00102\t1,500.50\r\n"TF/00388";500\n\nTF/00991').people,
    ).toEqual([
      { payrollNumber: 'TF/00102', amount: '1500.50' },
      { payrollNumber: 'TF/00388', amount: '500' },
      { payrollNumber: 'TF/00991' },
    ]);
  });

  it.each([
    ['TF/1\nTF/2, five', 'The amount on line 2 can’t be read.'],
    ['TF/00102, -500\nTF/00388, 500', 'The amount on line 1 can’t be read.'],
    ['TF/1, 0', 'The amount on line 1 can’t be read.'],
    ['TF/1\n, 500', 'Line 2 has no payroll number.'],
    ['TF/1, 5\ntf / 1, 6', 'Line 2 names somebody who is on the list already.'],
  ])('says which line of %j is wrong', (text, problem) => {
    expect(readPeopleList(text).problem).toBe(problem);
  });

  it('says so when the platform would not take so many', () => {
    const text = Array.from({ length: 25_000 }, (_, index) => `TF/${String(index)}, 1500`);
    expect(readPeopleList(text.join('\n')).problem).toBe(TOO_MANY_PEOPLE);
  });
});

describe('joining a payment', () => {
  const problems = (paid: string, people = '') =>
    joinSchemaFor('5300', new Map([[PAYMENT, paid]]))
      .safeParse({ receiptId: PAYMENT, results: [], people })
      .error?.issues.map(({ path }) => path[0]);

  it('asks who is unpaid only when the payment is less than the file', () => {
    expect(problems('5300')).toBeUndefined();
    expect(problems('4800')).toEqual(['people']);
    expect(problems('4800', 'TF/00388, 500')).toBeUndefined();
    expect(problems('6000')).toEqual(['receiptId']);
    // The list is read only while it shows.
    expect(problems('4800', 'TF/1, 0')).toEqual(['people']);
    expect(problems('5300', 'TF/1, 0')).toBeUndefined();
    expect(gapOf('5300', '4800')).toBe('500');
  });

  it('sends nobody when the payment covers the file, whatever was typed before', () => {
    const values = {
      receiptId: PAYMENT,
      results: ['UNKNOWN' as const],
      people: 'TF/1, 5\nTF/2',
    };
    expect(joinBody(values, false)).toEqual({
      receipt_id: PAYMENT,
      unpaid: [{ payroll_number: 'TF/1', amount: '5' }, { payroll_number: 'TF/2' }],
      unpaid_variances: ['UNKNOWN'],
    });
    expect(joinBody(values, true)).toEqual({
      receipt_id: PAYMENT,
      unpaid: [],
      unpaid_variances: [],
    });
  });
});
