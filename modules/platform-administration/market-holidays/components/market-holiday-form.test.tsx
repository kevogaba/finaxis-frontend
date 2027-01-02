import { describe, expect, it, vi, type Mock } from 'vitest';
import type { FormAction } from '@/lib/api/action-result';
import { fireEvent, renderWithProviders, screen, waitFor } from '@/test/test-utils';
import userEvent from '@testing-library/user-event';
import { MarketHolidayForm } from './market-holiday-form';

const LIST = '/platform-admin/market-holidays';
const TOO_SOON =
  "This date is too soon. A holiday must fall at least two days ahead (UTC), and after every institution's business date in this market.";

async function fillAndSubmit(action: Mock<FormAction>) {
  renderWithProviders(<MarketHolidayForm listHref={LIST} action={action} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('combobox', { name: /Market/ }));
  await user.click(screen.getByRole('option', { name: /Kenya/ }));
  fireEvent.change(screen.getByLabelText(/Holiday date/), { target: { value: '2026-09-08' } });
  fireEvent.change(screen.getByLabelText(/Holiday name/), { target: { value: 'Too early' } });
  fireEvent.change(screen.getByLabelText(/Source citation/), {
    target: { value: 'Gazette Notice 9002 of 2026' },
  });
  await user.click(screen.getByRole('button', { name: 'Add holiday' }));
  return user;
}

describe('MarketHolidayForm', () => {
  it('returns a refused date to its own field and keeps the request reference', async () => {
    const action = vi.fn<FormAction>().mockResolvedValue({
      ok: false,
      formError: TOO_SOON,
      fieldErrors: {},
      code: 'lifecycle.market_holiday_date_not_future',
      requestId: 'req-7f3',
    });
    await fillAndSubmit(action);

    const date = screen.getByLabelText(/Holiday date/);
    await waitFor(() => {
      expect(date).toHaveAttribute('aria-invalid', 'true');
    });
    expect(screen.getByText(TOO_SOON)).toBeInTheDocument();
    expect(screen.getByText(/Reference: req-7f3/)).toBeInTheDocument();
  });

  it('sends the same Idempotency-Key on a retry after a refusal', async () => {
    const action = vi.fn<FormAction>().mockResolvedValue({
      ok: false,
      formError: 'Try again.',
      fieldErrors: {},
      code: null,
      requestId: null,
    });
    const user = await fillAndSubmit(action);
    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });

    const submit = screen.getByRole('button', { name: 'Add holiday' });
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
    await user.click(submit);
    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(2);
    });

    const [first, second] = action.mock.calls.map((call) => call[1]);
    expect(first?.get('idempotencyKey')).toBeTruthy();
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
  });

  it('shows a safe message, not the thrown detail, when the action rejects', async () => {
    const action = vi.fn<FormAction>().mockRejectedValue(new Error('internal stack detail'));
    await fillAndSubmit(action);

    expect(await screen.findByText(/We couldn't confirm this holiday/)).toBeInTheDocument();
    expect(screen.queryByText(/internal stack detail/)).not.toBeInTheDocument();
  });
});
