import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { PeriodActions, type PeriodActionView } from './period-actions';

const { periodTransitionAction } = vi.hoisted(() => ({
  periodTransitionAction: vi.fn(),
}));
vi.mock('../fiscal-actions', () => ({
  periodTransitionAction: (...args: unknown[]) => periodTransitionAction(...args) as unknown,
}));

const PERIOD_ID = '22222222-2222-4222-8222-222222222222';
const NOT_ENDED = {
  ok: false,
  formError: "This period hasn't ended yet. Tick “Close before the period ends” to close it early.",
  fieldErrors: {},
  code: 'accounting.fiscal_period_not_ended',
  requestId: 'req-9',
} as const;
const NETWORK = {
  ok: false,
  formError: 'Something went wrong. Try again in a moment.',
  fieldErrors: {},
  code: null,
  requestId: null,
} as const;

function renderActions(actions: PeriodActionView[]) {
  renderWithProviders(
    <PeriodActions
      periodId={PERIOD_ID}
      periodName="March 2026"
      actions={actions}
      contextOrganisationId="org-1"
    />,
  );
}

describe('PeriodActions', () => {
  beforeEach(() => {
    periodTransitionAction.mockReset();
  });

  it('renders a blocked action disabled with its reason', () => {
    renderActions([
      { action: 'close', allowed: false, reason: 'Only an open period can be closed.' },
    ]);

    const close = screen.getByRole('button', { name: 'Close period' });
    expect(close).toBeDisabled();
    expect(close).toHaveAccessibleDescription('Only an open period can be closed.');
  });

  it('shows Close period and not Request close when the switch is off', () => {
    renderActions([{ action: 'close', allowed: true }]);

    expect(screen.getByRole('button', { name: 'Close period' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Request close' })).toBeNull();
  });

  it('shows Request close only when the switch is on', () => {
    renderActions([{ action: 'requestClose', allowed: true }]);

    expect(screen.getByRole('button', { name: 'Request close' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Close period' })).toBeNull();
  });

  it('shows both when the switch is unknown', () => {
    renderActions([
      { action: 'close', allowed: true },
      { action: 'requestClose', allowed: true },
    ]);

    expect(screen.getByRole('button', { name: 'Close period' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Request close' })).toBeEnabled();
  });

  it('the close dialog sends closeBeforePeriodEnd when ticked and keeps the reason after a named failure', async () => {
    const user = userEvent.setup();
    periodTransitionAction.mockResolvedValueOnce(NOT_ENDED).mockResolvedValueOnce({ ok: true });
    renderActions([{ action: 'close', allowed: true }]);

    await user.click(screen.getByRole('button', { name: 'Close period' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Close March 2026?')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Early close');
    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Close before the period ends' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Close period' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "This period hasn't ended yet.",
    );
    expect(within(dialog).getByRole('textbox', { name: 'Reason' })).toHaveValue('Early close');
    expect(
      within(dialog).getByRole('checkbox', { name: 'Close before the period ends' }),
    ).toBeChecked();

    await user.click(within(dialog).getByRole('button', { name: 'Close period' }));
    await waitFor(() => {
      expect(periodTransitionAction).toHaveBeenCalledTimes(2);
    });

    const [id, action, , formData] = periodTransitionAction.mock.calls[0] as [
      string,
      string,
      unknown,
      FormData,
    ];
    expect(id).toBe(PERIOD_ID);
    expect(action).toBe('close');
    expect(formData.get('closeBeforePeriodEnd')).toBe('on');
    expect(formData.get('reason')).toBe('Early close');
  });

  it('reuses the dialog idempotency key on a retry', async () => {
    const user = userEvent.setup();
    periodTransitionAction.mockResolvedValueOnce(NETWORK).mockResolvedValueOnce({ ok: true });
    renderActions([{ action: 'reopen', allowed: true }]);

    await user.click(screen.getByRole('button', { name: 'Reopen period' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Late invoice');
    await user.click(within(dialog).getByRole('button', { name: 'Reopen period' }));
    await waitFor(() => {
      expect(periodTransitionAction).toHaveBeenCalledTimes(1);
    });
    await user.click(within(dialog).getByRole('button', { name: 'Reopen period' }));
    await waitFor(() => {
      expect(periodTransitionAction).toHaveBeenCalledTimes(2);
    });

    const [first, second] = periodTransitionAction.mock.calls.map((call) => call[3] as FormData);
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
  });
});
