import { describe, expect, it } from 'vitest';
import { policyFixture } from './policy-fixtures';
import {
  changesOf,
  newStage,
  policyBody,
  policyDefaults,
  policyFormSchema,
  stageFormSchema,
  statedStage,
  tryFormSchema,
  type StageFormValues,
} from './policy-schemas';

const stage = (over: Partial<StageFormValues> = {}): StageFormValues => ({
  ...newStage([]),
  type: 'APPROVAL',
  ...over,
});
const problems = (over: Partial<StageFormValues>) => {
  const parsed = stageFormSchema('KES').safeParse(stage(over));
  return parsed.success ? [] : parsed.error.issues.map(({ path }) => path.join('.'));
};

describe('a whole version', () => {
  it('names the stage whose amount is no amount, before it looks at them together', () => {
    const parsed = policyFormSchema('KES').safeParse({
      name: 'Standard loans',
      code: 'STANDARD',
      effectiveFrom: '2027-01-01',
      stages: [stage(), stage({ above: 'abc' })],
    });
    expect(parsed.error?.issues.map(({ path }) => path.join('.'))).toEqual(['stages.1.above']);
  });
});

describe('one stage', () => {
  it('asks what happens, in which place, and for how many people', () => {
    expect(problems({})).toEqual([]);
    expect(problems({ type: '' })).toEqual(['type']);
    expect(problems({ sequence: '21' })).toEqual(['sequence']);
    expect(problems({ sequence: '1.5' })).toEqual(['sequence']);
    expect(problems({ quorum: '0' })).toEqual(['quorum']);
    expect(problems({ quorum: '16' })).toEqual(['quorum']);
  });

  it('takes amounts of the currency that end above where they start', () => {
    expect(problems({ above: '100', upTo: '200' })).toEqual([]);
    expect(problems({ above: '100', upTo: '100.00' })).toEqual(['upTo']);
    expect(problems({ above: '9', upTo: '10' })).toEqual([]);
    expect(problems({ above: '1.001' })).toEqual(['above']);
    expect(problems({ upTo: 'all' })).toEqual(['upTo']);
  });

  it('comes after the others, and no later than the last place', () => {
    expect(newStage([]).sequence).toBe('1');
    expect(newStage([{ sequence: '4' }, { sequence: '2' }]).sequence).toBe('5');
    expect(newStage([{ sequence: '20' }]).sequence).toBe('20');
  });

  it('drops what its kind does not ask for', () => {
    expect(statedStage(stage({ type: 'RECOMMENDATION', override: true })).override).toBe(false);
    expect(changesOf('BOARD')).toEqual({ scope: 'TENANT' });
    expect(changesOf('APPROVAL')).toEqual({ rejection: 'ANY_REJECTS' });
    expect(changesOf('RECOMMENDATION')).toEqual({ rejection: 'ANY_REJECTS', override: false });
  });
});

describe('a whole version', () => {
  const values = () => ({ ...policyDefaults(policyFixture()), effectiveFrom: '2027-01-01' });

  it('starts from the version it follows, without its start', () => {
    const defaults = policyDefaults(policyFixture());
    expect(defaults).toMatchObject({ name: 'Standard loans', code: 'STANDARD', effectiveFrom: '' });
    expect(defaults.stages.map(({ above, upTo }) => [above, upTo])).toEqual([
      ['', '100000.00'],
      ['100000.00', ''],
      ['', ''],
    ]);
    expect(policyDefaults(null).stages).toEqual([]);
  });

  it('is sent in order, with an open band left out', () => {
    const { stages, ...rest } = values();
    const parsed = policyFormSchema('KES').parse({ ...rest, stages: [...stages].reverse() });
    const body = policyBody(parsed);
    expect(body).toMatchObject({ code: 'STANDARD', effective_from: '01-01-2027' });
    expect(body.stages.map(({ sequence }) => sequence)).toEqual([1, 2, 3]);
    expect(body.stages[0]).toEqual({
      sequence: 1,
      stage_type: 'APPROVAL',
      band_from: '0',
      band_to: '100000.00',
      flags: [],
      scope: 'BRANCH',
      quorum: 1,
      rejection_rule: 'ANY_REJECTS',
      may_override_appraisal: false,
    });
    expect(body.stages[2]).not.toHaveProperty('band_to');
  });

  it('says what is wrong with the stages together, on the stages', () => {
    const parsed = policyFormSchema('KES').safeParse({ ...values(), stages: [] });
    expect(parsed.error?.issues).toEqual([
      expect.objectContaining({ path: ['stages'], message: 'Add at least one stage.' }),
    ]);
  });
});

it('tries a loan of an amount of the currency', () => {
  expect(tryFormSchema('KES').safeParse({ amount: ' 5000 ', kinds: [] }).data?.amount).toBe('5000');
  expect(tryFormSchema('KES').safeParse({ amount: '', kinds: [] }).success).toBe(false);
});
