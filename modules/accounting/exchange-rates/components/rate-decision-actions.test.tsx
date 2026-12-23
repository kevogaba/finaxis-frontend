import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import { RateDecisionActions } from './rate-decision-actions';

type Action = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
const { approve, reject, withdraw } = vi.hoisted(() => ({
  approve: vi.fn<Action>(),
  reject: vi.fn<Action>(),
  withdraw: vi.fn<Action>(),
}));
vi.mock('../rate-actions', () => ({
  approveRateAction: approve,
  rejectRateAction: reject,
  withdrawRateAction: withdraw,
}));

const PROPS = {
  rateId: 'ea000000-0000-4000-8000-000000000001',
  approveDescription: 'It replaces the approved rate of 129.5 KES per 1 USD.',
  contextOrganisationId: 'org-1',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('RateDecisionActions', () => {
  it('confirms an approval with what it replaces, and sends the rate', async () => {
    approve.mockResolvedValue({ ok: true });
    renderWithProviders(
      <RateDecisionActions {...PROPS} offers={[{ kind: 'approve', reason: null }]} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(PROPS.approveDescription)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => {
      expect(approve).toHaveBeenCalledTimes(1);
    });
    const sent = approve.mock.calls[0]?.[1];
    expect(sent?.get('rateId')).toBe(PROPS.rateId);
    expect(sent?.get('contextOrganisationId')).toBe('org-1');
    expect(sent?.get('idempotencyKey')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('keeps the dialog and shows the named refusal', async () => {
    approve.mockResolvedValue({
      ok: false,
      formError: 'This rate has already been decided. Refresh the page to see it.',
      fieldErrors: {},
      code: 'accounting.exchange_rate_not_pending',
      requestId: null,
    });
    renderWithProviders(
      <RateDecisionActions {...PROPS} offers={[{ kind: 'approve', reason: null }]} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Approve' }),
    );
    expect(await screen.findByText(/already been decided/)).toBeInTheDocument();
  });

  it('shows a blocked decision disabled, described by its reason', () => {
    const reason = 'You proposed this rate, so someone else must approve or reject it.';
    renderWithProviders(
      <RateDecisionActions
        {...PROPS}
        offers={[
          { kind: 'approve', reason },
          { kind: 'reject', reason },
          { kind: 'withdraw', reason: null },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toHaveAccessibleDescription(reason);
    expect(screen.getAllByText(reason)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeEnabled();
  });
});
