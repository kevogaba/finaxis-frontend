import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { ACCOUNT_ROLES, type MappableAccount } from '../account-roles';
import { MappingSetForm, ROLE_STEPS } from './mapping-set-form';

const { createMappingSetAction, amendMappingSetAction } = vi.hoisted(() => ({
  createMappingSetAction: vi.fn(),
  amendMappingSetAction: vi.fn(),
}));
vi.mock('../mapping-actions', () => ({ createMappingSetAction, amendMappingSetAction }));

const uuid = (n: number) => `0c000000-0000-4000-8000-00000000000${n}`;
const account = (n: number, name: string, overrides: Partial<MappableAccount> = {}) => ({
  id: uuid(n),
  code: `100${n}`,
  name,
  currencyCode: 'KES',
  accountClass: 'ASSET',
  isControlAccount: false,
  designation: null,
  usable: true,
  ...overrides,
});
const ACCOUNTS = [
  account(1, 'Till'),
  account(2, 'Loans', { isControlAccount: true }),
  account(3, 'Interest', { accountClass: 'INCOME' }),
  account(4, 'Old till', { usable: false }),
];

const show = (props: Partial<React.ComponentProps<typeof MappingSetForm>> = {}) =>
  renderWithProviders(
    <MappingSetForm accounts={ACCOUNTS} truncated={false} cancelHref="/x" {...props} />,
  );

/** Continue until the named step shows. */
const goTo = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  const labels = ['The set', ...ROLE_STEPS.map((step) => step.label)];
  const shown = () => labels.indexOf(screen.getByRole('heading', { level: 2 }).textContent);
  for (let at = shown(); at < labels.indexOf(label); at += 1) {
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(shown()).toBe(at + 1);
    });
  }
};

beforeEach(() => {
  vi.clearAllMocks();
  createMappingSetAction.mockResolvedValue({ ok: true });
  amendMappingSetAction.mockResolvedValue({ ok: true });
});

describe('MappingSetForm', () => {
  it('asks for every role once, at most eight a step', () => {
    const asked = ROLE_STEPS.flatMap((step) => [...step.roles]);
    expect([...asked].sort()).toEqual(ACCOUNT_ROLES.map((role) => role.value).sort());
    for (const step of ROLE_STEPS) expect(step.roles.length).toBeLessThanOrEqual(8);
  });

  it('offers each role only the accounts that can hold it, then sends the chosen ones', async () => {
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole('textbox', { name: 'Code' }), 'KE-1');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Kenya');

    await goTo(user, 'Cash');
    await user.click(screen.getByRole('combobox', { name: 'Cash' }));
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await user.click(screen.getByRole('option', { name: /Till/ }));

    await goTo(user, 'Loans');
    await user.click(screen.getByRole('combobox', { name: 'Loan principal' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      '1001 · Till (KES)',
      '1002 · Loans (KES)',
    ]);
    await user.keyboard('{Escape}');
    await goTo(user, "Members' money");
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => {
      expect(createMappingSetAction).toHaveBeenCalledOnce();
    });
    const sent = createMappingSetAction.mock.calls[0]?.[1] as FormData;
    expect(sent.get('code')).toBe('KE-1');
    expect(JSON.parse(sent.get('accounts') as string)).toEqual({ CASH: uuid(1) });
  });

  it('asks for at least one account and sends nothing', async () => {
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole('textbox', { name: 'Code' }), 'KE-1');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Kenya');
    await goTo(user, "Members' money");
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('Choose an account for at least one role.')).toBeInTheDocument();
    expect(createMappingSetAction).not.toHaveBeenCalled();
  });

  it('keeps an account a role can no longer use in view, and refuses it', async () => {
    const user = userEvent.setup();
    show({
      draft: { id: uuid(9), rowVersion: 2, code: 'KE-1' },
      initial: { name: 'Kenya', description: '', accounts: { CASH: uuid(4) } },
    });
    expect(screen.getByRole('textbox', { name: 'Code' })).toBeDisabled();
    await goTo(user, 'Cash');
    expect(screen.getByRole('combobox', { name: 'Cash' })).toHaveValue('1004 · Old till (KES)');
    expect(screen.getByText(/can't be used for this role any more/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/One role has an account it can't use/)).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 5')).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: 'Cash' }));
    await user.click(screen.getByRole('option', { name: /1001/ }));
    await goTo(user, "Members' money");
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(amendMappingSetAction).toHaveBeenCalledOnce();
    });
    expect((amendMappingSetAction.mock.calls[0]?.[2] as FormData).get('rowVersion')).toBe('2');
  });

  it('shows an account it could not read, keeps it on a save, and lets it be cleared', async () => {
    const user = userEvent.setup();
    show({
      draft: { id: uuid(9), rowVersion: 2, code: 'KE-1' },
      initial: { name: 'Kenya', description: '', accounts: { CASH: uuid(8), SETTLEMENT: uuid(1) } },
    });
    await goTo(user, 'Cash');
    const cash = screen.getByRole('combobox', { name: 'Cash' });
    expect(cash).toHaveValue('Account 0c000000');
    expect(cash).toHaveAccessibleDescription(/couldn't read this account/);
    const sent = (call: number) =>
      JSON.parse(
        (amendMappingSetAction.mock.calls[call]?.[2] as FormData).get('accounts') as string,
      ) as unknown;
    await goTo(user, "Members' money");
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(amendMappingSetAction).toHaveBeenCalledTimes(1);
    });
    expect(sent(0)).toEqual({ CASH: uuid(8), SETTLEMENT: uuid(1) });

    // The buttons rest until the save is over.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();
    });
    for (const label of ['Fees', 'Loans', 'Cash']) {
      await user.click(screen.getByRole('button', { name: 'Back' }));
      expect(await screen.findByRole('heading', { level: 2, name: label })).toBeInTheDocument();
    }
    await user.clear(screen.getByRole('combobox', { name: 'Cash' }));
    await goTo(user, "Members' money");
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(amendMappingSetAction).toHaveBeenCalledTimes(2);
    });
    expect(sent(1)).toEqual({ SETTLEMENT: uuid(1) });
  });

  it('goes back to the first step when the platform refuses the code', async () => {
    createMappingSetAction.mockResolvedValue({
      ok: false,
      formError: 'Check the fields.',
      fieldErrors: { code: 'Another set has this code.' },
      code: 'x',
      requestId: null,
    });
    const user = userEvent.setup();
    show({ initial: { name: 'Kenya', description: '', accounts: { CASH: uuid(1) } } });
    await user.type(screen.getByRole('textbox', { name: 'Code' }), 'KE-1');
    await goTo(user, "Members' money");
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('Another set has this code.')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 5')).toBeInTheDocument();
  });

  it('says when the chart has more accounts than the lists offer', async () => {
    const user = userEvent.setup();
    show({ truncated: true, initial: { name: 'Kenya', description: '', accounts: {} } });
    await user.type(screen.getByRole('textbox', { name: 'Code' }), 'KE-1');
    await goTo(user, 'Cash');
    expect(screen.getByText(/The chart has more accounts than this form/)).toBeInTheDocument();
  });
});
