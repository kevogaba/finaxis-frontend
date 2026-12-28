import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { PeriodAction, RequestDecision } from '../fiscal-rules';
import { PeriodActions } from './period-actions';

const { closeRequestDecisionAction, periodTransitionAction } = vi.hoisted(() => ({
  closeRequestDecisionAction: vi.fn(),
  periodTransitionAction: vi.fn(),
}));
vi.mock('../fiscal-actions', () => ({
  closeRequestDecisionAction: (...args: unknown[]) =>
    closeRequestDecisionAction(...args) as unknown,
  periodTransitionAction: (...args: unknown[]) => periodTransitionAction(...args) as unknown,
}));

const PERIOD_ID = '22222222-2222-4222-8222-222222222222';
const REQUEST_ID = '33333333-3333-4333-8333-333333333333';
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

function renderActions(
  actions: PeriodAction[],
  closesYear: string | null = null,
  decisions: RequestDecision[] = [],
  closeProblems: string[] = [],
) {
  renderWithProviders(
    <PeriodActions
      periodId={PERIOD_ID}
      periodName="March 2026"
      actions={actions}
      closesYear={closesYear}
      closeProblems={closeProblems}
      request={decisions.length > 0 ? { id: REQUEST_ID, decisions } : null}
      links={[{ id: 'tb', label: 'Trial balance', href: '/tb' }]}
      contextOrganisationId="org-1"
    />,
  );
}

describe('PeriodActions', () => {
  beforeEach(() => {
    periodTransitionAction.mockReset();
    closeRequestDecisionAction.mockReset();
  });

  /** The buttons in the header, the menu's last. */
  const buttons = () => screen.getAllByRole('button').map((node) => node.textContent);

  it('puts the close first and asking for one beside it, with the reports in the menu', async () => {
    const user = userEvent.setup();
    renderActions(['close', 'requestClose']);

    expect(buttons()).toEqual(['Request close', 'Close period', '']);
    await user.click(screen.getByRole('button', { name: 'More actions for March 2026' }));
    expect(screen.getByRole('menuitem', { name: 'Trial balance' })).toHaveAttribute('href', '/tb');
  });

  it('makes Request close the one button when it is the only way to close', () => {
    renderActions(['requestClose']);

    expect(buttons()).toEqual(['Request close', '']);
  });

  it('keeps Lock, which is for good, last in the menu', async () => {
    const user = userEvent.setup();
    renderActions(['reopen', 'lock']);

    expect(buttons()).toEqual(['Reopen period', '']);
    await user.click(screen.getByRole('button', { name: 'More actions for March 2026' }));
    expect(screen.getAllByRole('menuitem').map((node) => node.textContent)).toEqual([
      'Trial balance',
      'Lock period',
    ]);
  });

  it('decides the pending request from the header', async () => {
    const user = userEvent.setup();
    closeRequestDecisionAction.mockResolvedValueOnce({ ok: true });
    renderActions([], null, ['approve', 'reject']);

    expect(buttons()).toEqual(['Reject', 'Approve and close', '']);
    await user.click(screen.getByRole('button', { name: 'Approve and close' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve and close March 2026?' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve and close' }));
    await waitFor(() => {
      expect(closeRequestDecisionAction).toHaveBeenCalledWith(
        REQUEST_ID,
        'approve',
        null,
        expect.any(FormData),
      );
    });
  });

  it('says what would refuse the close, and still lets the request go', async () => {
    periodTransitionAction.mockResolvedValue({ ok: true });
    renderActions(['requestClose'], null, [], ['accounting.fiscal_period_previous_not_closed']);
    await userEvent.click(screen.getByRole('button', { name: 'Request close' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(
      'You can send the request now, but the period closes only when these are put right.',
    );
    expect(
      within(within(dialog).getByRole('list', { name: 'What stands in the way' })).getByText(
        'An earlier period is still open. Close it first.',
      ),
    ).toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Month end');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Request close' }));
    await waitFor(() => {
      expect(periodTransitionAction).toHaveBeenCalledTimes(1);
    });
  });

  it('says the same to whoever approves, and nothing to someone rejecting', async () => {
    renderActions([], null, ['approve', 'reject'], ['accounting.fiscal_period_not_ended']);
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.queryByRole('list', { name: 'What stands in the way' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Approve and close' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Approving now would be refused/);
  });

  it('gives the requester Withdraw and no decision', () => {
    renderActions([], null, ['withdraw']);

    expect(buttons()).toEqual(['Withdraw request', '']);
  });

  it('the close dialog sends closeBeforePeriodEnd when ticked and keeps the reason after a named failure', async () => {
    const user = userEvent.setup();
    periodTransitionAction.mockResolvedValueOnce(NOT_ENDED).mockResolvedValueOnce({ ok: true });
    renderActions(['close']);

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

  it.each([
    ['close', 'Close period', 'Close March 2026 and FY 2026?'],
    ['requestClose', 'Request close', 'Ask to close March 2026 and FY 2026?'],
  ] as const)(
    'on the last period, %s says it closes the year and offers no early close',
    async (action, label, title) => {
      const user = userEvent.setup();
      renderActions([action], 'FY 2026');
      await user.click(screen.getByRole('button', { name: label }));

      const dialog = screen.getByRole('dialog', { name: title });
      expect(dialog).toHaveTextContent('closing it closes the year');
      expect(dialog).toHaveTextContent('can never be reversed');
      expect(within(dialog).queryByRole('checkbox')).toBeNull();
    },
  );

  it('reopening the last period says the closing journals stay', async () => {
    const user = userEvent.setup();
    renderActions(['reopen'], 'FY 2026');
    await user.click(screen.getByRole('button', { name: 'Reopen period' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('posts only the difference');
  });

  it('reuses the dialog idempotency key on a retry', async () => {
    const user = userEvent.setup();
    periodTransitionAction.mockResolvedValueOnce(NETWORK).mockResolvedValueOnce({ ok: true });
    renderActions(['reopen']);

    await user.click(screen.getByRole('button', { name: 'Reopen period' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Late invoice');
    await user.click(within(dialog).getByRole('button', { name: 'Reopen period' }));
    await waitFor(() => {
      expect(periodTransitionAction).toHaveBeenCalledTimes(1);
    });
    // The button stays disabled until the failure is back.
    await within(dialog).findByRole('alert');
    await user.click(within(dialog).getByRole('button', { name: 'Reopen period' }));
    await waitFor(() => {
      expect(periodTransitionAction).toHaveBeenCalledTimes(2);
    });

    const [first, second] = periodTransitionAction.mock.calls.map((call) => call[3] as FormData);
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
  });
});
