import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import { ProposeRatesForm } from './propose-rates-form';

const { propose } = vi.hoisted(() => ({
  propose: vi.fn<(previous: ActionResult | null, formData: FormData) => Promise<ActionResult>>(),
}));
vi.mock('../rate-actions', () => ({ proposeRatesAction: propose }));

const show = (props: Partial<Parameters<typeof ProposeRatesForm>[0]> = {}) =>
  renderWithProviders(
    <ProposeRatesForm
      functionalCurrency="KES"
      today="2026-09-07"
      todayIsBusinessDate
      contextOrganisationId="org-1"
      cancelHref="/accounting/exchange-rates"
      {...props}
    />,
  );

const textbox = (name: string) => screen.getByRole('textbox', { name });
const dateField = (number: number) => screen.getByLabelText(new RegExp(`^Date ${number}`));

async function fill(number: number, currency: string, date: string, rate: string) {
  await userEvent.type(textbox(`Currency ${number}`), currency);
  fireEvent.change(dateField(number), { target: { value: date } });
  await userEvent.type(textbox(`Rate ${number}`), rate);
}

beforeEach(() => {
  propose.mockReset();
  propose.mockResolvedValue({ ok: true });
});

describe('ProposeRatesForm', () => {
  it('says which way the rate reads, with the currency typed so far', async () => {
    show();
    expect(textbox('Rate 1')).toHaveAccessibleDescription('KES per 1 unit of the currency.');
    await userEvent.type(textbox('Currency 1'), 'usd');
    expect(textbox('Rate 1')).toHaveAccessibleDescription('KES per 1 USD.');
  });

  it('starts from a correction', () => {
    show({ initial: { currencyCode: 'EUR', rateType: 'CLOSING', rateDate: '2026-08-31' } });
    expect(textbox('Currency 1')).toHaveValue('EUR');
    expect(dateField(1)).toHaveValue('2026-08-31');
    expect(screen.getByRole('combobox', { name: 'Type 1' })).toHaveTextContent('Closing');
  });

  it('sends every rate with one key', async () => {
    show();
    await fill(1, 'usd', '2026-09-04', '129.50');
    await userEvent.click(screen.getByRole('button', { name: 'Add another rate' }));
    // The new row repeats the date.
    expect(dateField(2)).toHaveValue('2026-09-04');
    await userEvent.type(textbox('Currency 2'), 'EUR');
    await userEvent.type(textbox('Rate 2'), '151.2');
    await userEvent.click(screen.getByRole('button', { name: 'Propose 2 rates' }));
    await waitFor(() => {
      expect(propose).toHaveBeenCalledTimes(1);
    });
    const sent = propose.mock.calls[0]?.[1];
    const ratesJson = sent?.get('ratesJson');
    expect(typeof ratesJson === 'string' && JSON.parse(ratesJson)).toEqual([
      { currencyCode: 'USD', rateType: 'DAILY', rateDate: '2026-09-04', rate: '129.50' },
      { currencyCode: 'EUR', rateType: 'DAILY', rateDate: '2026-09-04', rate: '151.2' },
    ]);
    expect(sent?.get('contextOrganisationId')).toBe('org-1');
  });

  it('shows a repeated row on the later one, and sends nothing', async () => {
    show();
    await fill(1, 'USD', '2026-09-04', '129.5');
    await userEvent.click(screen.getByRole('button', { name: 'Add another rate' }));
    await userEvent.type(textbox('Currency 2'), 'USD');
    await userEvent.type(textbox('Rate 2'), '130');
    await userEvent.click(screen.getByRole('button', { name: 'Propose 2 rates' }));
    const second = screen.getByRole('group', { name: 'Rate 2' });
    expect(
      await within(second).findByText(
        'Rate 1 has the same currency, type and date. Keep one of them.',
      ),
    ).toBeInTheDocument();
    expect(propose).not.toHaveBeenCalled();
  });

  it('warns about a future date without blocking it', async () => {
    show();
    await fill(1, 'USD', '2026-09-08', '129.5');
    expect(screen.getByText(/after today's business date/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Propose rate' }));
    await waitFor(() => {
      expect(propose).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps what was typed when the batch is refused', async () => {
    propose.mockResolvedValue({
      ok: false,
      formError: 'This rate already has a proposal waiting for approval.',
      fieldErrors: {},
      code: 'accounting.exchange_rate_pending',
      requestId: 'r-1',
    });
    show();
    await fill(1, 'USD', '2026-09-04', '129.5');
    await userEvent.click(screen.getByRole('button', { name: 'Propose rate' }));
    expect(await screen.findByText(/already has a proposal/)).toBeInTheDocument();
    expect(textbox('Rate 1')).toHaveValue('129.5');
  });

  it('removes a row', async () => {
    show();
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Add another rate' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove rate 1' }));
    expect(screen.queryByRole('group', { name: 'Rate 2' })).toBeNull();
  });
});
