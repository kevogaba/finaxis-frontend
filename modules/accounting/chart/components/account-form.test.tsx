import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { UUID_PATTERN } from '@/lib/api/wire';
import type { GlAccount } from '../chart-contract';
import { AccountForm } from './account-form';

const { createAccountAction, updateAccountAction } = vi.hoisted(() => ({
  createAccountAction: vi.fn(),
  updateAccountAction: vi.fn(),
}));
vi.mock('../chart-actions', () => ({
  createAccountAction: (...args: unknown[]) => createAccountAction(...args) as unknown,
  updateAccountAction: (...args: unknown[]) => updateAccountAction(...args) as unknown,
}));

const ORG = '00000000-0000-0000-0000-000000000000';
const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';

const DRAFT: GlAccount = {
  id: ACCOUNT_ID,
  code: '1000.CASH',
  name: 'Cash on hand',
  accountClass: 'ASSET',
  usage: 'POSTABLE',
  status: 'DRAFT',
  normalBalance: 'DEBIT',
  parentAccountId: null,
  description: null,
  isContraAccount: false,
  manualPostingAllowed: true,
  isControlAccount: true,
  controlSubledgerKind: 'TELLER_CASH',
  currencyCode: 'KES',
  designation: null,
  balanceWatch: null,
  isMonetary: true,
  statusReason: null,
  rowVersion: 3,
  createdBy: null,
  submittedBy: null,
  approvedBy: null,
};

const DUPLICATE = {
  ok: false,
  formError: 'Check the highlighted fields and try again.',
  fieldErrors: { code: 'That account code is already in use.' },
  code: 'accounting.gl_account_duplicate_code',
  requestId: 'req-7',
};

/** The FormData an action received: argument 1 of a create, argument 2 of an update. */
const sent = (mock: { mock: { calls: unknown[][] } }, call: number, argument: number) =>
  Object.fromEntries(mock.mock.calls[call]?.[argument] as FormData) as Record<string, unknown>;

async function chooseOption(user: UserEvent, field: RegExp, option: string) {
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
}

function renderForm(props: Partial<ComponentProps<typeof AccountForm>> = {}) {
  renderWithProviders(<AccountForm cancelHref="/accounting/accounts" {...props} />);
}

describe('AccountForm', () => {
  beforeEach(() => {
    createAccountAction.mockReset();
    updateAccountAction.mockReset();
  });

  it('checks the required fields on the client before calling the action', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    expect(await screen.findByText('Enter a code.')).toBeInTheDocument();
    expect(screen.getByText('Enter a name.')).toBeInTheDocument();
    expect(createAccountAction).not.toHaveBeenCalled();
  });

  it('shows a server error on a checkbox next to it and marks it invalid', async () => {
    const user = userEvent.setup();
    createAccountAction.mockResolvedValueOnce({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
      fieldErrors: { isControlAccount: 'A control account needs a sub-ledger kind.' },
      code: 'accounting.control_account_invalid',
      requestId: 'req-8',
    });
    renderForm({ contextOrganisationId: ORG });

    await user.type(screen.getByRole('textbox', { name: /^Code/ }), '6100');
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Rent expense');
    await chooseOption(user, /^Account class/, 'Expense');
    await chooseOption(user, /^Usage/, 'Postable');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    await screen.findByText('A control account needs a sub-ledger kind.');
    const box = screen.getByRole('checkbox', { name: /Control account/ });
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription('A control account needs a sub-ledger kind.');
  });

  it('on an active account leaves only the name, description, monetary flag and balance watch editable', () => {
    renderForm({ account: { ...DRAFT, status: 'ACTIVE' }, contextOrganisationId: ORG });

    for (const name of [/^Name/, /^Description/]) {
      expect(screen.getByRole('textbox', { name })).toBeEnabled();
    }
    expect(screen.getByRole('checkbox', { name: 'Monetary' })).toBeEnabled();
    for (const name of [/^Code/, /Parent account ID/, /Currency code/]) {
      expect(screen.getByRole('textbox', { name })).toBeDisabled();
    }
    for (const name of [/^Usage/, /Designation/, /Control sub-ledger kind/]) {
      expect(screen.getByRole('combobox', { name })).toHaveAttribute('aria-disabled', 'true');
    }
    expect(screen.getByRole('combobox', { name: 'Balance watch' })).not.toHaveAttribute(
      'aria-disabled',
    );
    for (const name of ['Manual posting allowed', 'Control account', 'Contra account']) {
      expect(screen.getByRole('checkbox', { name })).toBeDisabled();
    }
  });

  it('sends a create with one minted key, shows the named code error, and retries with the same key', async () => {
    const user = userEvent.setup();
    createAccountAction.mockResolvedValueOnce(DUPLICATE).mockResolvedValueOnce(DUPLICATE);
    renderForm({ contextOrganisationId: ORG });

    await user.type(screen.getByRole('textbox', { name: /^Code/ }), '6100');
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Rent expense');
    await chooseOption(user, /^Account class/, 'Expense');
    await chooseOption(user, /^Usage/, 'Postable');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    expect(await screen.findByText('That account code is already in use.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('req-7');
    expect(screen.getByRole('textbox', { name: /^Code/ })).toHaveAttribute('aria-invalid', 'true');

    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => {
      expect(createAccountAction).toHaveBeenCalledTimes(2);
    });

    const first = sent(createAccountAction, 0, 1);
    expect(first).toMatchObject({
      idempotencyKey: expect.stringMatching(UUID_PATTERN) as unknown,
      contextOrganisationId: ORG,
      code: '6100',
      name: 'Rent expense',
      isContraAccount: 'false',
      manualPostingAllowed: 'false',
      isControlAccount: 'false',
    });
    expect(first).not.toHaveProperty('isMonetary');
    expect(sent(createAccountAction, 1, 1).idempotencyKey).toBe(first.idempotencyKey);
  });

  it('on edit, sends only the changed fields and an explicit false for an unchecked box', async () => {
    const user = userEvent.setup();
    updateAccountAction.mockResolvedValueOnce({ ok: true });
    renderForm({ account: DRAFT });

    await user.clear(screen.getByRole('textbox', { name: /^Name/ }));
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Till cash');
    await user.click(screen.getByRole('checkbox', { name: 'Control account' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(updateAccountAction).toHaveBeenCalledTimes(1);
    });
    expect(updateAccountAction.mock.calls[0]?.[0]).toBe(ACCOUNT_ID);
    const body = sent(updateAccountAction, 0, 2);
    expect(body).toMatchObject({ name: 'Till cash', isControlAccount: 'false' });
    expect(body).not.toHaveProperty('code');
    expect(body).not.toHaveProperty('usage');
    expect(body).not.toHaveProperty('accountClass');
    expect(body).not.toHaveProperty('isContraAccount');
  });

  // The platform can add a reference code this build does not list: the record keeps it, so the
  // form must still save the fields that changed.
  it('keeps an unknown stored code on edit, labelled by its code, and still saves other fields', async () => {
    const user = userEvent.setup();
    updateAccountAction.mockResolvedValueOnce({ ok: true });
    renderForm({ account: { ...DRAFT, usage: 'SUSPENSE_LEDGER' } });

    expect(screen.getByRole('combobox', { name: /^Usage/ })).toHaveTextContent('SUSPENSE_LEDGER');
    await user.clear(screen.getByRole('textbox', { name: /^Name/ }));
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Till cash');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(updateAccountAction).toHaveBeenCalledTimes(1);
    });
    expect(sent(updateAccountAction, 0, 2)).toMatchObject({ name: 'Till cash' });
    expect(sent(updateAccountAction, 0, 2)).not.toHaveProperty('usage');
  });

  // A lower-case or padded currency is normalised before it is checked, on create and on edit.
  it('says what the chosen designation needs', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AccountForm cancelHref="/accounting/accounts" />);
    const designation = screen.getByRole('combobox', { name: 'Designation' });
    expect(designation).toHaveAccessibleDescription(/Only one account can hold each/);
    await user.click(designation);
    await user.click(screen.getByRole('option', { name: 'Retained earnings' }));
    expect(designation).toHaveAccessibleDescription(/Needs a postable equity account/);
  });

  it('sends a typed lower-case currency code in upper case', async () => {
    const user = userEvent.setup();
    createAccountAction.mockResolvedValueOnce(DUPLICATE);
    renderForm({ contextOrganisationId: ORG });

    await user.type(screen.getByRole('textbox', { name: /^Code/ }), '6100');
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Rent expense');
    await chooseOption(user, /^Account class/, 'Expense');
    await chooseOption(user, /^Usage/, 'Postable');
    await user.type(screen.getByRole('textbox', { name: /^Currency code/ }), 'kes');
    await user.click(screen.getByRole('button', { name: 'Create draft' }));

    await waitFor(() => {
      expect(createAccountAction).toHaveBeenCalledTimes(1);
    });
    expect(sent(createAccountAction, 0, 1)).toMatchObject({ currencyCode: 'KES' });
  });

  it('shows the account class and contra flag read-only on edit, and says nothing changed', async () => {
    const user = userEvent.setup();
    renderForm({ account: DRAFT });

    expect(screen.getByRole('textbox', { name: /^Account class/ })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Contra account' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText("You haven't changed anything yet.")).toBeInTheDocument();
    expect(updateAccountAction).not.toHaveBeenCalled();
  });
});
