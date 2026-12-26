import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import { employmentDefaults } from '../../applications/employment-schema';
import { blankParty, type PartyFormValues } from '../../applications/related-parties-schema';
import type { KeptValue } from '../kept';

type Action = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
const actions = vi.hoisted(() => ({
  proposeEmployment: vi.fn<Action>(),
  proposeIdentifier: vi.fn<Action>(),
  proposeParty: vi.fn<Action>(),
}));
vi.mock('../set-change-actions', () => actions);
vi.mock('../../applications/application-actions', () => ({}));

const { IdentifierChangeForm } = await import('./identifier-change-form');
const { EmploymentChangeForm } = await import('./employment-change-form');
const { PartyChangeForm } = await import('./party-change-form');

const draft = { memberId: 'm-1', rowVersion: 4 };
const box = (name: RegExp | string) => screen.getByRole('textbox', { name });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const sent = async (action: { mock: { calls: Parameters<Action>[] } }) => {
  await waitFor(() => {
    expect(action.mock.calls).toHaveLength(1);
  });
  const formData = action.mock.calls[0]?.[1] ?? new FormData();
  const { values, ...rest } = Object.fromEntries(formData) as Record<string, string>;
  return { ...rest, values: JSON.parse(values ?? '{}') as Record<string, unknown> };
};
const hidden = (over: Partial<KeptValue>): KeptValue => ({
  entry: 'e',
  field: 'value',
  label: 'Passport',
  mask: '****2345',
  as: 'number',
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  for (const action of Object.values(actions)) {
    action.mockResolvedValue({
      ok: false,
      formError: 'It was refused.',
      fieldErrors: {},
      code: null,
      requestId: null,
    });
  }
});

describe('IdentifierChangeForm', () => {
  const show = (removes = false) =>
    renderWithProviders(
      <IdentifierChangeForm
        draft={draft}
        type="TAX_ID"
        mask="*******432Z"
        removes={removes}
        kept={[
          hidden({}),
          hidden({ entry: 'f', label: 'Phone', mask: '*********0101', as: 'phone' }),
        ]}
        country="KE"
      />,
    );

  it('asks for the new number, then for every other one again', async () => {
    show();
    expect(screen.getByText(/On record: \*+432Z/)).toBeInTheDocument();
    await press('Continue');
    expect(await screen.findByText('Enter the number or contact.')).toBeInTheDocument();
    await userEvent.type(box(/Tax number/), 'A009999432Z');
    await press('Continue');
    await userEvent.type(await screen.findByRole('textbox', { name: /Passport/ }), 'BK099999');
    await press('Propose change');
    expect(await screen.findByText('This is not the one on record, ****2345.')).toBeInTheDocument();
    expect(actions.proposeIdentifier).not.toHaveBeenCalled();
    await userEvent.clear(box(/Passport/));
    await userEvent.type(box(/Passport/), 'bk 012345');
    await userEvent.type(box(/Phone/), '700000101');
    await press('Propose change');
    expect(await sent(actions.proposeIdentifier)).toMatchObject({
      memberId: 'm-1',
      rowVersion: '4',
      proposes: '1',
      values: { type: 'TAX_ID', value: 'A009999432Z', kept: ['BK012345', '+254700000101'] },
    });
  });

  it('asks only for the others when one is taken off', async () => {
    show(true);
    expect(screen.queryByRole('textbox', { name: /Tax number/ })).not.toBeInTheDocument();
    expect(screen.getByText(/taken off the record once a second person approves/)).toBeVisible();
    await userEvent.type(box(/Passport/), 'BK012345');
    await userEvent.type(box(/Phone/), '700000101');
    await press('Propose change');
    expect(await sent(actions.proposeIdentifier)).toMatchObject({
      removes: '1',
      values: { type: 'TAX_ID' },
    });
  });
});

describe('EmploymentChangeForm', () => {
  it('needs nothing typed to take off the only employment', async () => {
    renderWithProviders(
      <EmploymentChangeForm
        draft={draft}
        entryId="e-1"
        removes
        defaults={employmentDefaults([])}
        kept={[]}
      />,
    );
    await press('Propose change');
    expect(await sent(actions.proposeEmployment)).toMatchObject({ entryId: 'e-1', removes: '1' });
  });

  it('says what the hidden number of the employment is on record', () => {
    renderWithProviders(
      <EmploymentChangeForm
        draft={draft}
        entryId="e-1"
        mask="****0417"
        defaults={employmentDefaults([])}
        kept={[]}
      />,
    );
    expect(box('Payroll number')).toHaveValue('');
    expect(screen.getByText(/On record: \*\*\*\*0417.*left blank, it is taken off/)).toBeVisible();
  });
});

describe('PartyChangeForm', () => {
  const nominee = (fullName: string, share: string): PartyFormValues => ({
    ...blankParty('NOMINEE'),
    fullName,
    relationship: 'Spouse',
    dateOfBirth: '1985-05-02',
    share,
  });
  const show = (props: Partial<Parameters<typeof PartyChangeForm>[0]>) =>
    renderWithProviders(
      <PartyChangeForm
        draft={draft}
        kind="NOMINEE"
        defaults={{ parties: [nominee('Otieno', '60.00'), nominee('Adhiambo', '40.00')] }}
        index={0}
        kept={[]}
        today="2026-09-07"
        country="KE"
        {...props}
      />,
    );

  it('changes every nominee’s share with one of them, to exactly 100', async () => {
    show({ part: 'share', entryId: 'a', masks: { contact: '*********0102' } });
    expect(screen.getByText(/On record: \*+0102/)).toBeVisible();
    await userEvent.type(box(/^Contact/), '0700000102');
    await userEvent.clear(box(/Share of Otieno/));
    await userEvent.type(box(/Share of Otieno/), '50');
    await press('Propose change');
    expect(
      await screen.findByText(/come to 90.00%. Together they have to be 100.00%/),
    ).toBeVisible();
    await userEvent.clear(box(/Share of Adhiambo/));
    await userEvent.type(box(/Share of Adhiambo/), '50');
    await press('Propose change');
    expect(await sent(actions.proposeParty)).toMatchObject({
      own: '0',
      part: 'share',
      shares: '1',
      entryId: 'a',
      values: {
        parties: [{ share: '50', contact: '+254700000102' }, { share: '50' }],
      },
    });
  });

  it('adds a nominee in steps, and leaves the shares out for anybody else', async () => {
    const defaults = { parties: [nominee('Otieno', '100.00'), blankParty('NOMINEE')] };
    const { unmount } = show({ defaults, index: 1 });
    await userEvent.type(box(/Full name/), 'Baraka');
    await userEvent.type(box(/Relationship/), 'Son');
    await userEvent.type(screen.getByLabelText(/Date of birth/), '1990-01-01');
    await press('Continue');
    expect(await screen.findByRole('textbox', { name: /Share of Baraka/ })).toBeVisible();
    expect(box(/Share of Otieno/)).toHaveValue('100.00');
    unmount();
    show({
      kind: 'NEXT_OF_KIN',
      defaults: { parties: [nominee('Otieno', '100.00'), blankParty('NEXT_OF_KIN')] },
      index: 1,
    });
    expect(screen.queryByRole('textbox', { name: /Share/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Propose change' })).toBeVisible();
  });

  it('asks for a guardian when only the platform finds the nominee under 18', async () => {
    actions.proposeParty.mockResolvedValue({
      ok: false,
      formError: 'This nominee is under 18, so a guardian is needed.',
      fieldErrors: { 'parties.0.guardianName': "Enter the guardian's name." },
      code: 'member.guardian_required',
      requestId: null,
    });
    show({ part: 'person', entryId: 'a' });
    expect(screen.queryByRole('textbox', { name: /Guardian/ })).not.toBeInTheDocument();
    await press('Propose change');
    expect(await screen.findByRole('textbox', { name: /Guardian's name/ })).toBeVisible();
    expect(screen.getByText("Enter the guardian's name.")).toBeVisible();
    await userEvent.type(box(/Guardian's name/), 'Asha');
    await userEvent.type(box(/Guardian's contact/), '0700000103');
    await press('Propose change');
    await waitFor(() => {
      expect(actions.proposeParty).toHaveBeenCalledTimes(2);
    });
  });

  it('takes a nominee off with what the others receive', async () => {
    show({ defaults: { parties: [nominee('Otieno', '60.00')] }, index: -1, entryId: 'b' });
    await userEvent.clear(box(/Share of Otieno/));
    await userEvent.type(box(/Share of Otieno/), '100');
    await press('Propose change');
    expect(await sent(actions.proposeParty)).toMatchObject({
      own: '-1',
      removes: '1',
      shares: '1',
      entryId: 'b',
    });
  });
});
