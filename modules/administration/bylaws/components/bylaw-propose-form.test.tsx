import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import type { BylawParameters } from '../bylaw-contract';
import { BylawProposeForm } from './bylaw-propose-form';

const ORG = '11111111-1111-4111-8111-111111111111';
const REFUSED: ActionResult = {
  ok: false,
  formError: 'A proposal is already pending.',
  fieldErrors: {},
  code: 'member.bylaw_pending_exists',
  requestId: 'r-1',
};
const APPROVED: BylawParameters = {
  entranceFee: { amount: '500', currency: 'KES' },
  exitNoticeDays: 60,
  dormancyMonths: 12,
  allowedMemberTypes: ['INDIVIDUAL'],
};

function renderForm(current: BylawParameters | null, result: ActionResult = REFUSED) {
  const action = vi.fn((_previous: ActionResult | null, _formData: FormData) =>
    Promise.resolve(result),
  );
  renderWithProviders(
    <BylawProposeForm
      currencyCode="KES"
      current={current}
      startsAfter={current ? '1 Jan 2026' : null}
      contextOrganisationId={ORG}
      action={action}
    />,
  );
  return action;
}

const setStart = () =>
  fireEvent.change(screen.getByLabelText(/In force from/), { target: { value: '2027-01-01' } });
const submit = () => screen.getByRole('button', { name: 'Propose by-laws' });

describe('BylawProposeForm', () => {
  it('starts from the approved values and sends what was changed with the rest', async () => {
    const action = renderForm(APPROVED);
    const user = userEvent.setup();
    expect(screen.getByLabelText(/Entrance fee/)).toHaveValue('500');
    expect(screen.getByRole('checkbox', { name: 'Individual' })).toBeChecked();
    expect(screen.getByText(/after 1 Jan 2026/)).toBeInTheDocument();

    setStart();
    await user.clear(screen.getByLabelText(/Exit notice/));
    await user.type(screen.getByLabelText(/Exit notice/), '90');
    await user.click(screen.getByRole('checkbox', { name: 'Group' }));
    await user.click(submit());

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });
    const data = action.mock.calls[0]?.[1];
    expect(Object.fromEntries(data ?? new FormData())).toMatchObject({
      currencyCode: 'KES',
      effectiveFrom: '2027-01-01',
      entranceFee: '500',
      exitNoticeDays: '90',
      dormancyMonths: '12',
      allowedMemberTypes: 'INDIVIDUAL,GROUP',
      contextOrganisationId: ORG,
    });
  });

  it('names every missing field of a first version, and sends nothing', async () => {
    const action = renderForm(null);
    await userEvent.setup().click(submit());

    expect(
      await screen.findByText(
        'Check the highlighted fields: In force from, Entrance fee, Exit notice, Dormancy, Member types.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Choose at least one member type.')).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it('shows a refusal with its reference, keeps the values and replays the same key', async () => {
    const action = renderForm(APPROVED);
    const user = userEvent.setup();
    setStart();
    await user.click(submit());
    expect(
      await screen.findByText('A proposal is already pending. Reference: r-1'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Entrance fee/)).toHaveValue('500');

    await user.click(submit());
    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(2);
    });
    const keys = action.mock.calls.map((call) => call[1].get('idempotencyKey'));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });
});
