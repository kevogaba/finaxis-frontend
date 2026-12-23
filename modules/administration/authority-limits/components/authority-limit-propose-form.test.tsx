import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import {
  AuthorityLimitProposeForm,
  type AuthorityLimitProposeFormProps,
} from './authority-limit-propose-form';

const CALLER = '10000000-0000-4000-8000-00000000000a';
const FELIX = '10000000-0000-4000-8000-00000000000d';
const ADMIN_ROLE = '20000000-0000-4000-8000-000000000002';
const ORG = '11111111-1111-4111-8111-111111111111';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SELF_NOTE =
  'This limit is on you or a role you hold, so proposing it needs the permission to assign access to yourself.';

const REFUSED: ActionResult = {
  ok: false,
  formError: 'We could not confirm this change.',
  fieldErrors: {},
  code: 'network_error',
  requestId: null,
};

/** A propose action that records each submit and answers with the given result. */
function recordingAction(result: ActionResult = REFUSED) {
  return vi.fn((_previous: ActionResult | null, _formData: FormData) => Promise.resolve(result));
}

function renderForm(
  overrides: Partial<AuthorityLimitProposeFormProps> = {},
  action = recordingAction(),
) {
  renderWithProviders(
    <AuthorityLimitProposeForm
      roles={[{ id: ADMIN_ROLE, label: 'Tenant admin' }]}
      roleNote={null}
      people={[{ id: FELIX, label: 'Felix Omondi (felix@example.test)' }]}
      peopleNote={null}
      defaultSubjectType="ROLE"
      currencyCode="KES"
      callerId={CALLER}
      canAssignSelf={false}
      heldRoleIds={[]}
      contextOrganisationId={ORG}
      action={action}
      {...overrides}
    />,
  );
  return action;
}

/** Fills the fields a proposal needs, with a role subject, and a window that starts on `from`. */
async function fillRoleProposal(user: ReturnType<typeof userEvent.setup>, from = '2027-01-04') {
  await user.click(screen.getByRole('combobox', { name: 'Role' }));
  await user.click(screen.getByRole('option', { name: 'Tenant admin' }));
  await user.type(screen.getByLabelText(/Maximum amount/), '250000.50');
  fireEvent.change(screen.getByLabelText(/In force from/), { target: { value: from } });
}

describe('AuthorityLimitProposeForm', () => {
  it('submits the form with one minted idempotency key and the institution context', async () => {
    const action = renderForm();
    const user = userEvent.setup();
    await fillRoleProposal(user);
    await user.click(screen.getByRole('button', { name: 'Propose limit' }));

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });
    const formData = action.mock.calls[0]?.[1];
    expect(formData?.get('idempotencyKey')).toMatch(UUID);
    expect(formData?.get('roleId')).toBe(ADMIN_ROLE);
    expect(formData?.get('maxAmount')).toBe('250000.50');
    expect(formData?.get('currencyCode')).toBe('KES');
    expect(formData?.get('contextOrganisationId')).toBe(ORG);
  });

  it('keeps the typed values and replays the same idempotency key after a failed submit', async () => {
    const action = renderForm();
    const user = userEvent.setup();
    await fillRoleProposal(user);
    await user.click(screen.getByRole('button', { name: 'Propose limit' }));
    await screen.findByText('We could not confirm this change.');

    // The failure leaves every field as typed: the amount and the start date survive the reset.
    expect(screen.getByLabelText(/Maximum amount/)).toHaveValue('250000.50');
    expect(screen.getByLabelText(/In force from/)).toHaveValue('2027-01-04');
    expect(screen.getByRole('combobox', { name: 'Role' })).toHaveValue('Tenant admin');

    await user.click(screen.getByRole('button', { name: 'Propose limit' }));
    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(2);
    });
    const first = action.mock.calls[0]?.[1].get('idempotencyKey');
    const second = action.mock.calls[1]?.[1].get('idempotencyKey');
    expect(second).toBe(first);
  });

  it('blocks a limit on the caller themselves until they may assign access to themselves', async () => {
    const action = renderForm({
      defaultSubjectType: 'USER',
      people: [{ id: CALLER, label: 'Caller (caller@example.test)' }],
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Person' }));
    await user.click(screen.getByRole('option', { name: 'Caller (caller@example.test)' }));

    // The self rule is said before the platform refuses it, and there is nothing to submit.
    expect(screen.getByText(SELF_NOTE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Propose limit' })).not.toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it('lets the caller propose on a role they hold when they may assign access to themselves', async () => {
    renderForm({ canAssignSelf: true, heldRoleIds: [ADMIN_ROLE] });
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Role' }));
    await user.click(screen.getByRole('option', { name: 'Tenant admin' }));
    expect(screen.queryByText(SELF_NOTE)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Propose limit' })).toBeEnabled();
  });
});
