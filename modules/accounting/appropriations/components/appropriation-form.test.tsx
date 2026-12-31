import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import { appropriation, APPROPRIATION_ID, DIVIDENDS, WELFARE } from '../appropriation-fixtures';
import { formValuesOf } from '../appropriation-form-schema';
import { MAX_TRANSFERS, type TransferAccount } from '../transfer-account';
import type { AppropriationSection } from '../appropriation-sections';
import { AppropriationForm } from './appropriation-form';

const { create, amend } = vi.hoisted(() => ({
  create: vi.fn<(previous: unknown, formData: FormData) => Promise<ActionResult>>(),
  amend: vi.fn<(id: string, previous: unknown, formData: FormData) => Promise<ActionResult>>(),
}));
vi.mock('../appropriation-actions', () => ({
  createAppropriationAction: create,
  amendAppropriationAction: amend,
}));

const welfare: TransferAccount = {
  id: WELFARE,
  label: '3000-8.2 · Member welfare reserve',
  state: 'available',
};
const dividends: TransferAccount = {
  id: DIVIDENDS,
  label: '3000-8.3 · Dividend reserve',
  state: 'available',
};
type Props = Parameters<typeof AppropriationForm>[0];
const show = (props: Partial<Props> = {}) =>
  renderWithProviders(
    <AppropriationForm
      accounts={[welfare, dividends]}
      truncated={false}
      currency="KES"
      cancelHref="/accounting/appropriations"
      contextOrganisationId="org-1"
      {...props}
    />,
  );
const date = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value } });
};
const save = (name = 'Create draft') => userEvent.click(screen.getByRole('button', { name }));
const sentValues = (formData: FormData | undefined) => {
  const json = formData?.get('valuesJson');
  return typeof json === 'string' ? (JSON.parse(json) as Record<string, unknown>) : null;
};

describe('AppropriationForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    create.mockResolvedValue({ ok: true });
    amend.mockResolvedValue({ ok: true });
  });

  const next = () => userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  const fillYear = async () => {
    date('Year end', '2025-12-31');
    date('AGM date', '2026-03-20');
    date('Posting date', '2026-03-31');
    await next();
    expect(await screen.findByRole('heading', { name: 'Transfers' })).toBeVisible();
  };
  const choose = async (label: string, option: string) => {
    await userEvent.click(screen.getByRole('combobox', { name: label }));
    await userEvent.click(await screen.findByRole('option', { name: option }));
  };
  const editing = (section: AppropriationSection, props: Partial<Props> = {}) => {
    show({
      draft: { id: APPROPRIATION_ID, rowVersion: 3, section },
      initial: formValuesOf(appropriation()),
      ...props,
    });
  };

  it('creates a draft in two steps, with a transfer, a dividend and a running total', async () => {
    show();
    await fillYear();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Transfer to the statutory reserve' }),
      '1000',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add a transfer' }));
    await choose('Reserve account 1', welfare.label);
    await userEvent.type(screen.getByRole('textbox', { name: 'Amount 1' }), '500');
    expect(screen.getByRole('status')).toHaveTextContent(/1,500\.00/);
    await choose('Dividend account', dividends.label);
    await userEvent.type(screen.getByRole('textbox', { name: 'Most it may pay' }), '750');
    expect(screen.getByRole('status')).toHaveTextContent(/2,250\.00/);
    await save();
    await waitFor(() => {
      expect(create).toHaveBeenCalledTimes(1);
    });
    const formData = create.mock.calls[0]?.[1];
    expect(sentValues(formData)).toMatchObject({
      yearEndDate: '2025-12-31',
      statutoryReserveAmount: '1000',
      transfers: [{ accountId: WELFARE, amount: '500' }],
      dividendAccountId: DIVIDENDS,
      dividendAmount: '750',
    });
    expect(formData?.get('contextOrganisationId')).toBe('org-1');
  });

  it('opens one transfer at a time, and leaves none unfinished', async () => {
    show();
    await fillYear();
    const add = () => userEvent.click(screen.getByRole('button', { name: 'Add a transfer' }));
    await add();
    await add();
    expect(await screen.findByText('Choose an account.')).toBeVisible();
    await choose('Reserve account 1', welfare.label);
    await userEvent.type(screen.getByRole('textbox', { name: 'Amount 1' }), '500');
    await add();
    expect(await screen.findByRole('combobox', { name: 'Reserve account 2' })).toHaveFocus();
    expect(screen.queryByRole('combobox', { name: 'Reserve account 1' })).not.toBeInTheDocument();
    const first = screen.getByRole('group', { name: 'Transfer 1' });
    expect(first).toHaveTextContent(welfare.label);
    expect(first).toHaveTextContent(/500\.00/);
    await userEvent.click(within(first).getByRole('button', { name: 'Remove transfer 1' }));
    expect(screen.getByRole('combobox', { name: 'Reserve account 1' })).toHaveValue('');
  });

  it('asks for the declared surplus only when it is declared', async () => {
    show();
    const figure = () => screen.queryByRole('textbox', { name: /^Declared surplus/ });
    expect(figure()).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /^Declared/ }));
    expect(figure()).toBeVisible();
  });

  it('stops at a step that is not complete, and at an appropriation of nothing', async () => {
    show();
    await next();
    expect(await screen.findAllByText('Choose a date.')).toHaveLength(3);
    await fillYear();
    await save();
    expect(await screen.findByText(/^Give at least one amount/)).toBeVisible();
    expect(create).not.toHaveBeenCalled();
  });

  it('goes back to the step a refusal is about, and keeps what was typed', async () => {
    create.mockResolvedValue({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
      fieldErrors: { yearEndDate: 'No closed fiscal year ends on this date.' },
      code: 'accounting.appropriation_year_not_closed',
      requestId: null,
    });
    show({ initial: formValuesOf(appropriation()) });
    await next();
    await save();
    expect(await screen.findByText('No closed fiscal year ends on this date.')).toBeVisible();
    expect(screen.getByLabelText(/^Year end/)).toHaveValue('2025-12-31');
  });

  it('edits one part, at the version it was opened at, and sends the rest unchanged', async () => {
    editing('lines');
    expect(screen.queryByLabelText(/^Year end/)).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Reserve account 1' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit transfer 1' }));
    expect(screen.getByRole('combobox', { name: 'Reserve account 1' })).toHaveValue(welfare.label);
    await userEvent.click(screen.getByRole('button', { name: 'Remove transfer 1' }));
    await save('Save changes');
    await waitFor(() => {
      expect(amend).toHaveBeenCalled();
    });
    const [id, , formData] = amend.mock.calls[0] ?? [];
    expect([id, formData?.get('rowVersion')]).toEqual([APPROPRIATION_ID, '3']);
    expect(sentValues(formData)).toMatchObject({ yearEndDate: '2025-12-31', transfers: [] });
  });

  it('says what a draft must give the reserve and may take altogether', () => {
    const own = appropriation();
    show({
      draft: { id: APPROPRIATION_ID, rowVersion: 3, section: 'lines' },
      initial: formValuesOf(own),
      limits: own.limits,
    });
    const description = (text: string | null) => text?.replaceAll('\u00a0', ' ');
    const reserve = screen.getByRole('textbox', { name: 'Transfer to the statutory reserve' });
    const help = document.getElementById(reserve.getAttribute('aria-describedby') ?? '');
    expect(description(help?.textContent ?? null)).toBe(
      "At least KES 1,000.00, your regulator's minimum.",
    );
    expect(description(screen.getByRole('status').textContent)).toBe(
      'Total from retained earnings: KES 1,500.00 of KES 9,000.00',
    );
  });

  it('says a refusal about another part above the form', async () => {
    amend.mockResolvedValue({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
      fieldErrors: { yearEndDate: 'No closed fiscal year ends on this date.' },
      code: 'accounting.appropriation_year_not_closed',
      requestId: null,
    });
    editing('lines');
    await save('Save changes');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No closed fiscal year ends on this date.',
    );
  });

  it('sets the interest on member deposits aside, and takes it out again', async () => {
    editing('lines');
    await choose('Interest account', dividends.label);
    await userEvent.type(screen.getByRole('textbox', { name: 'Most the interest may pay' }), '900');
    await save('Save changes');
    await waitFor(() => {
      expect(amend).toHaveBeenCalled();
    });
    expect(sentValues(amend.mock.calls[0]?.[2])).toMatchObject({
      depositInterestAccountId: DIVIDENDS,
      depositInterestAmount: '900',
    });
    // It is off while the save runs, and the action was called before the save ended.
    const remove = screen.getByRole('button', { name: 'Remove the interest' });
    await waitFor(() => {
      expect(remove).toBeEnabled();
    });
    await userEvent.click(remove);
    expect(screen.getByRole('combobox', { name: 'Interest account' })).toHaveValue('');
  });

  it('takes the dividend out again', async () => {
    editing('lines', {
      initial: {
        ...formValuesOf(appropriation()),
        dividendAccountId: DIVIDENDS,
        dividendAmount: '750',
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Remove the dividend' }));
    await save('Save changes');
    await waitFor(() => {
      expect(amend).toHaveBeenCalled();
    });
    expect(sentValues(amend.mock.calls[0]?.[2])).toMatchObject({
      dividendAccountId: '',
      dividendAmount: '',
    });
  });

  it('stops adding transfers at the limit, and says so', () => {
    const [transfer] = formValuesOf(appropriation()).transfers;
    if (!transfer) throw new Error('the fixture has a transfer');
    editing('lines', {
      initial: {
        ...formValuesOf(appropriation()),
        transfers: Array.from({ length: MAX_TRANSFERS }, () => transfer),
      },
    });
    expect(screen.queryByRole('button', { name: 'Add a transfer' })).not.toBeInTheDocument();
    expect(screen.getByText('An appropriation takes at most 20 transfers.')).toBeVisible();
  });

  it('will not save an account that can no longer take a transfer', async () => {
    editing('lines', { accounts: [{ ...welfare, state: 'unsuitable' }] });
    await save('Save changes');
    const row = screen.getByRole('group', { name: 'Transfer 1' });
    expect(await within(row).findByText(/can't take a transfer any more/)).toBeVisible();
    expect(amend).not.toHaveBeenCalled();
  });
});
