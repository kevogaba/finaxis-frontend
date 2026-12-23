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
  subject: 'USD daily rate',
  approveDescription: 'It replaces the approved rate of 129.5 KES per 1 USD.',
  contextOrganisationId: 'org-1',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('RateDecisionActions', () => {
  it('confirms an approval with what it replaces, and sends the rate', async () => {
    approve.mockResolvedValue({ ok: true });
    renderWithProviders(<RateDecisionActions {...PROPS} decisions={['approve']} />);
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
    renderWithProviders(<RateDecisionActions {...PROPS} decisions={['approve']} />);
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Approve' }),
    );
    expect(await screen.findByText(/already been decided/)).toBeInTheDocument();
  });

  it('shows only the decisions that are open', () => {
    renderWithProviders(<RateDecisionActions {...PROPS} decisions={['withdraw']} />);
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeEnabled();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('makes a link a button when it is all there is', () => {
    renderWithProviders(
      <RateDecisionActions
        {...PROPS}
        decisions={[]}
        links={[{ id: 'correct', label: 'Propose a correction', href: '/new' }]}
      />,
    );
    expect(screen.getByRole('link', { name: 'Propose a correction' })).toHaveAttribute(
      'href',
      '/new',
    );
  });
});
