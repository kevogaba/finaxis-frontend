import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import { appropriation, APPROPRIATION_ID, WELFARE } from '../appropriation-fixtures';
import { formValuesOf } from '../appropriation-form-schema';
import { MAX_TRANSFERS, type TransferAccount } from '../transfer-account';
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
const proposed: TransferAccount = {
  id: '0c000000-0000-4000-8000-000000000013',
  label: '3000-8.3 · Proposed dividends',
  state: 'available',
};
const show = (props: Partial<Parameters<typeof AppropriationForm>[0]> = {}) =>
  renderWithProviders(
    <AppropriationForm
      accounts={[welfare, proposed]}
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
const next = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('textbox', { name: 'Transfer to the statutory reserve' });
};
const nextToTransfers = async (heading = 'Other transfers') => {
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('heading', { name: heading });
};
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

  it('creates a draft with a transfer and a dividend, and shows the running total', async () => {
    show();
    date('Year end', '2025-12-31');
    date('AGM date', '2026-03-20');
    date('Posting date', '2026-03-31');
    await next();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Transfer to the statutory reserve' }),
      '1000',
    );
    await userEvent.click(screen.getByRole('combobox', { name: 'Dividend account' }));
    await userEvent.click(await screen.findByRole('option', { name: proposed.label }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Dividend amount' }), '800');
    await nextToTransfers();
    await userEvent.click(screen.getByRole('button', { name: 'Add a transfer' }));
    await userEvent.click(screen.getByRole('combobox', { name: 'Reserve account 1' }));
    await userEvent.click(await screen.findByRole('option', { name: welfare.label }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Amount 1' }), '500');
    expect(screen.getByRole('status')).toHaveTextContent(/2,300\.00/);
    await save();
    await waitFor(() => {
      expect(create).toHaveBeenCalledTimes(1);
    });
    const formData = create.mock.calls[0]?.[1];
    expect(sentValues(formData)).toMatchObject({
      yearEndDate: '2025-12-31',
      statutoryReserveAmount: '1000',
      transfers: [{ accountId: WELFARE, amount: '500' }],
      dividendAccountId: proposed.id,
      dividendAmount: '800',
    });
    expect(formData?.get('contextOrganisationId')).toBe('org-1');
  });

  it('asks for the declared surplus only when it is declared', async () => {
    show();
    const figure = () => screen.queryByRole('textbox', { name: /^Declared surplus/ });
    expect(figure()).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /^Declared/ }));
    expect(figure()).toBeVisible();
  });

  it('stops at an empty form and says what is missing', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findAllByText('Choose a date.')).toHaveLength(3);
    date('Year end', '2025-12-31');
    date('AGM date', '2026-03-20');
    date('Posting date', '2026-03-31');
    await next();
    // Nothing here is required: a transfer may still follow.
    await nextToTransfers();
    await save();
    expect(
      await screen.findByText(
        'Give the statutory reserve or the dividend an amount, or add a transfer.',
      ),
    ).toBeVisible();
    expect(create).not.toHaveBeenCalled();
  });

  it('edits a draft with the version it was opened at, and can drop a transfer', async () => {
    show({
      draft: { id: APPROPRIATION_ID, rowVersion: 3 },
      initial: formValuesOf(appropriation()),
    });
    await next();
    await nextToTransfers();
    expect(screen.getByRole('combobox', { name: 'Reserve account 1' })).toHaveValue(welfare.label);
    await userEvent.click(screen.getByRole('button', { name: 'Remove transfer 1' }));
    await save('Save changes');
    await waitFor(() => {
      expect(amend).toHaveBeenCalled();
    });
    const [id, , formData] = amend.mock.calls[0] ?? [];
    expect([id, formData?.get('rowVersion')]).toEqual([APPROPRIATION_ID, '3']);
    expect(sentValues(formData)).toMatchObject({ transfers: [] });
  });

  const withTransfers = (count: number) => {
    const values = formValuesOf(appropriation());
    const [transfer] = values.transfers;
    if (!transfer) throw new Error('the fixture has a transfer');
    return { ...values, transfers: Array.from({ length: count }, () => transfer) };
  };
  const inputs = () =>
    within(screen.getByRole('form')).queryAllByRole('combobox').length +
    within(screen.getByRole('form')).queryAllByRole('textbox').length;

  it('keeps every step to eight fields, and stops at the limit', async () => {
    show({ initial: withTransfers(MAX_TRANSFERS) });
    await next();
    expect(inputs()).toBe(4);
    for (const first of [1, 5, 9, 13, 17]) {
      await nextToTransfers(`Transfers ${first} to ${first + 3}`);
      expect(inputs()).toBe(8);
    }
    expect(screen.queryByRole('button', { name: 'Add a transfer' })).toBeNull();
    expect(screen.getByText('An appropriation takes at most 20 transfers.')).toBeVisible();
  });

  it('opens a step for the fifth transfer once the four are right, and closes it again', async () => {
    show({ initial: withTransfers(4) });
    await next();
    await nextToTransfers();
    await userEvent.clear(screen.getByRole('textbox', { name: 'Amount 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add a transfer' }));
    expect(await screen.findByText(/Give an amount above zero/)).toBeVisible();
    await userEvent.type(screen.getByRole('textbox', { name: 'Amount 2' }), '7');
    await userEvent.click(screen.getByRole('button', { name: 'Add a transfer' }));
    expect(await screen.findByRole('heading', { name: 'Transfer 5' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Remove transfer 5' }));
    expect(await screen.findByRole('textbox', { name: 'Amount 2' })).toHaveValue('7');
  });

  it('opens the step of a transfer that is wrong on saving', async () => {
    show({
      initial: withTransfers(5),
      accounts: [{ ...welfare, state: 'unsuitable' }],
    });
    await next();
    await nextToTransfers('Transfers 1 to 4');
    await nextToTransfers('Transfer 5');
    await save();
    expect(await screen.findByRole('heading', { name: 'Transfers 1 to 4' })).toBeVisible();
    expect(screen.getAllByText(/can't take a transfer any more/)).not.toHaveLength(0);
    expect(create).not.toHaveBeenCalled();
  });

  it('will not save an account that can no longer take a transfer', async () => {
    show({
      draft: { id: APPROPRIATION_ID, rowVersion: 3 },
      initial: formValuesOf(appropriation()),
      accounts: [{ ...welfare, state: 'unsuitable' }],
    });
    await next();
    await nextToTransfers();
    await save('Save changes');
    const row = screen.getByRole('group', { name: 'Transfer 1' });
    expect(await within(row).findByText(/can't take a transfer any more/)).toBeVisible();
    expect(amend).not.toHaveBeenCalled();
  });

  it('returns to the step of a refused field, and keeps what was typed', async () => {
    amend.mockResolvedValue({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
      fieldErrors: { yearEndDate: 'No closed fiscal year ends on this date.' },
      code: 'accounting.appropriation_year_not_closed',
      requestId: null,
    });
    show({
      draft: { id: APPROPRIATION_ID, rowVersion: 3 },
      initial: formValuesOf(appropriation()),
    });
    await next();
    await nextToTransfers();
    await save('Save changes');
    expect(await screen.findByText('No closed fiscal year ends on this date.')).toBeVisible();
    expect(screen.getByLabelText(/^Year end/)).toHaveValue('2025-12-31');
  });
});
