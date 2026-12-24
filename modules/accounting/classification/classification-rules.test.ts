import { describe, expect, it } from 'vitest';
import type { Classification, ReportingLine } from './classification-contract';
import {
  classificationFields,
  classifyBlocked,
  formTitle,
  lineLabel,
  missingSchemes,
  parseUnclassifiedQuery,
  sameSet,
  schemeApplies,
} from './classification-rules';

const line = (id: string, scheme: string, more: Partial<ReportingLine> = {}): ReportingLine => ({
  id,
  scheme,
  statementCode: scheme,
  section: null,
  lineCode: id.toUpperCase(),
  labels: { en: `Line ${id}` },
  ...more,
});
const held = (lineId: string, scheme: string, inForce = true): Classification => ({
  scheme,
  statementCode: scheme,
  lineId,
  lineCode: lineId.toUpperCase(),
  labels: { sw: 'Mstari' },
  inForce,
});

describe('schemeApplies', () => {
  it.each([
    ['CASH_FLOW', 'ASSET', true],
    ['CASH_FLOW', 'INCOME', false],
    ['EQUITY_COMPONENT', 'EQUITY', true],
    ['EQUITY_COMPONENT', 'LIABILITY', false],
    ['RETURN_LINE', 'EXPENSE', true],
    ['LATER', 'EXPENSE', true],
  ])('%s for %s is %s', (scheme, accountClass, expected) => {
    expect(schemeApplies(scheme, accountClass)).toBe(expected);
  });
});

describe('classificationFields', () => {
  const requirements = { requiredSchemes: ['CASH_FLOW'] };

  it('has one field for each form that applies, a required statement marked', () => {
    const fields = classificationFields(
      { accountClass: 'ASSET' },
      [
        line('a', 'CASH_FLOW', { section: 'CASH' }),
        line('b', 'CASH_FLOW', { section: 'OPERATING' }),
        line('c', 'EQUITY_COMPONENT'),
        line('d', 'RETURN_LINE', { statementCode: 'F1' }),
        line('e', 'RETURN_LINE', { statementCode: 'F2' }),
      ],
      [held('b', 'CASH_FLOW')],
      requirements,
    );
    expect(fields.map(({ title, hint, value }) => [title, hint, value])).toEqual([
      ['Cash flow statement', 'Required by your regulatory pack.', 'b'],
      ['Regulatory return F1', 'Optional.', ''],
      ['Regulatory return F2', 'Optional.', ''],
    ]);
    expect(fields[0]?.options.map((option) => option.group)).toEqual([
      'Cash and cash equivalents',
      'Operating activities',
    ]);
  });

  it('asks for any one form of a required scheme that has several', () => {
    const fields = classificationFields(
      { accountClass: 'ASSET' },
      [
        line('d', 'RETURN_LINE', { statementCode: 'F1' }),
        line('e', 'RETURN_LINE', { statementCode: 'F2' }),
      ],
      [],
      { requiredSchemes: ['RETURN_LINE'] },
    );
    const hint = 'Your regulatory pack requires a line on at least one regulatory return.';
    expect(fields.map((field) => field.hint)).toEqual([hint, hint]);
  });

  it('offers an equity account no cash line, but keeps one it already holds', () => {
    const lines = [
      line('a', 'CASH_FLOW', { section: 'CASH' }),
      line('b', 'CASH_FLOW', { section: 'FINANCING' }),
    ];
    const equity = { accountClass: 'EQUITY' };
    const ids = (held: Classification[]) =>
      classificationFields(equity, lines, held, requirements)[0]?.options.map(({ id }) => id);
    expect(ids([])).toEqual(['b']);
    expect(ids([held('a', 'CASH_FLOW')])).toEqual(['b', 'a']);
  });

  it('keeps a held line the read left out, and drops one no longer in force', () => {
    const fields = classificationFields(
      { accountClass: 'ASSET' },
      [line('a', 'CASH_FLOW')],
      [held('z', 'CASH_FLOW'), held('y', 'RETURN_LINE', false)],
      requirements,
    );
    expect(fields).toHaveLength(1);
    expect(fields[0]?.value).toBe('z');
    expect(fields[0]?.options.map((option) => option.label)).toEqual(['A · Line a', 'Z · Mstari']);
  });
});

describe('missingSchemes', () => {
  it('counts only a line in force, and only schemes the class takes', () => {
    const required = ['CASH_FLOW', 'EQUITY_COMPONENT', 'RETURN_LINE'];
    expect(
      missingSchemes({ accountClass: 'ASSET' }, required, [
        held('a', 'CASH_FLOW', false),
        held('b', 'RETURN_LINE'),
      ]),
    ).toEqual(['CASH_FLOW']);
  });
});

describe('sameSet', () => {
  const [a, b] = [held('a', 'CASH_FLOW'), held('b', 'RETURN_LINE')];
  it('ignores order and sees a changed line', () => {
    expect(sameSet([a, b], [b, a])).toBe(true);
    expect(sameSet([a, b], [a])).toBe(false);
    expect(sameSet([a], [{ ...a, lineId: 'c' }])).toBe(false);
  });
});

describe('texts and queries', () => {
  it('falls back from the English label to any label, then the code', () => {
    expect(lineLabel({ sw: 'Fedha', en: 'Cash' }, 'A')).toBe('Cash');
    expect(lineLabel({ sw: 'Fedha' }, 'A')).toBe('Fedha');
    expect(lineLabel({}, 'A')).toBe('A');
    expect(formTitle('RETURN_LINE', 'MSP2_05')).toBe('Regulatory return MSP2_05');
  });

  it('says why an account has no lines to change', () => {
    expect(classifyBlocked({ usage: 'POSTABLE', status: 'INACTIVE' })).toBeNull();
    expect(classifyBlocked({ usage: 'HEADER', status: 'DRAFT' })).toMatch(/postable/);
    expect(classifyBlocked({ usage: 'POSTABLE', status: 'PENDING_APPROVAL' })).toMatch(/awaiting/);
  });

  it('drops a scheme it does not know', () => {
    const parse = (query: string) => parseUnclassifiedQuery(new URLSearchParams(query));
    expect(parse('scheme=OTHER&page=2')).toEqual({ scheme: null, page: 2, size: 20 });
    expect(parse('scheme=CASH_FLOW').scheme).toBe('CASH_FLOW');
  });
});
