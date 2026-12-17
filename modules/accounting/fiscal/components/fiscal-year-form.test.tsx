import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { FiscalYearForm } from './fiscal-year-form';

const { createFiscalYearAction } = vi.hoisted(() => ({
  createFiscalYearAction: vi.fn(),
}));
vi.mock('../fiscal-actions', () => ({
  createFiscalYearAction: (...args: unknown[]) => createFiscalYearAction(...args) as unknown,
}));

function renderForm() {
  renderWithProviders(
    <FiscalYearForm contextOrganisationId="org-1" cancelHref="/accounting/fiscal" />,
  );
}

describe('FiscalYearForm', () => {
  beforeEach(() => {
    createFiscalYearAction.mockReset();
  });

  it('shows only the CALENDAR_MONTHS fields by default', () => {
    renderForm();

    expect(screen.getByRole('textbox', { name: 'Start year' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Start month' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Pattern')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add period' })).toBeNull();
  });

  it('shows the Start month it will submit, January by default, and keeps a chosen month', async () => {
    const user = userEvent.setup();
    renderForm();

    expect(screen.getByRole('combobox', { name: 'Start month' })).toHaveTextContent('January');

    await user.click(screen.getByRole('combobox', { name: 'Start month' }));
    await user.click(await screen.findByRole('option', { name: 'March' }));
    expect(screen.getByRole('combobox', { name: 'Start month' })).toHaveTextContent('March');
  });

  it('switching to EXPLICIT shows one period row and Add period appends a row starting the next day', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('radio', { name: 'Periods I set out' }));
    expect(screen.getAllByLabelText(/^Starts/)).toHaveLength(1);

    fireEvent.change(screen.getByLabelText(/^Ends/), { target: { value: '2026-03-31' } });
    await user.click(screen.getByRole('button', { name: 'Add period' }));

    const starts = screen.getAllByLabelText(/^Starts/);
    expect(starts).toHaveLength(2);
    expect(starts[1]).toHaveValue('2026-04-01');
  });

  it('ties a server error on the explicit periods to the rows it describes', async () => {
    const user = userEvent.setup();
    const message = 'Each period must start the day after the one before it ends.';
    createFiscalYearAction.mockResolvedValueOnce({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
      fieldErrors: { periods: message },
      code: 'accounting.fiscal_period_not_contiguous',
      requestId: null,
    });
    renderForm();

    await user.type(screen.getByRole('textbox', { name: 'Code' }), 'FY26');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Financial year 2026');
    await user.click(screen.getByRole('radio', { name: 'Periods I set out' }));
    fireEvent.change(screen.getByLabelText(/^Starts/), { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText(/^Ends/), { target: { value: '2026-01-31' } });
    await user.click(screen.getByRole('button', { name: 'Create fiscal year' }));

    await waitFor(() => {
      expect(screen.getByText(message)).toBeInTheDocument();
    });
    const starts = screen.getByLabelText(/^Starts/);
    const ends = screen.getByLabelText(/^Ends/);
    expect(starts).toHaveAccessibleDescription(message);
    expect(ends).toHaveAccessibleDescription(message);
  });

  it('shows a code field error returned by the action', async () => {
    const user = userEvent.setup();
    createFiscalYearAction.mockResolvedValueOnce({
      ok: false,
      formError: 'Check the highlighted fields and try again.',
      fieldErrors: { code: 'That fiscal year code is already in use.' },
      code: 'accounting.fiscal_year_code_taken',
      requestId: null,
    });
    renderForm();

    await user.type(screen.getByRole('textbox', { name: 'Code' }), 'FY26');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Financial year 2026');
    await user.type(screen.getByRole('textbox', { name: 'Start year' }), '2026');
    await user.click(screen.getByRole('button', { name: 'Create fiscal year' }));

    await waitFor(() => {
      expect(screen.getByText('That fiscal year code is already in use.')).toBeInTheDocument();
    });
    const alert = screen.getByRole('alert');
    expect(
      within(alert).getByText('Check the highlighted fields and try again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Code' })).toHaveAttribute('aria-invalid', 'true');
  });
});
