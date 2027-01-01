import { describe, expect, it } from 'vitest';
import type { ActionResult } from '@/lib/api/action-result';
import { explainApplication } from './application-explained';

const refused = (code: string, field?: string): ActionResult => ({
  ok: false,
  code,
  requestId: null,
  formError: 'the platform’s own text',
  fieldErrors: {},
  ...(field !== undefined && { field }),
});
const said = (result: ActionResult) => (result.ok ? null : result.formError);

describe('explainApplication', () => {
  it('names what is missing', () => {
    const code = 'lending.application_incomplete';
    expect(said(explainApplication(refused(code, 'finances.monthly_income')))).toContain(
      'Write down the income each month first.',
    );
    expect(said(explainApplication(refused(code, 'something_new')))).toContain(
      'Something the law asks for is missing.',
    );
  });

  it('marks the field the product refused', () => {
    expect(
      explainApplication(refused('lending.application_invalid', 'economic_sector')),
    ).toMatchObject({ fieldErrors: { activity: expect.any(String) as string } });
  });

  it('never repeats the platform', () => {
    for (const code of ['lending.application_stale', 'lending.member_not_eligible']) {
      expect(said(explainApplication(refused(code)))).not.toContain('own text');
    }
    expect(explainApplication({ ok: true })).toEqual({ ok: true });
  });
});
