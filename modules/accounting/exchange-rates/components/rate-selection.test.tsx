import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import {
  RateSelectionBar,
  RateSelectionProvider,
  SelectAllRates,
  SelectRate,
} from './rate-selection';

type Action = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
const { approve, reject } = vi.hoisted(() => ({
  approve: vi.fn<Action>(),
  reject: vi.fn<Action>(),
}));
vi.mock('../rate-actions', () => ({ approveRatesAction: approve, rejectRatesAction: reject }));

const RATES = [
  { id: 'r-1', title: 'USD daily rate for 7 Sep 2026', text: '129.75 KES per 1 USD' },
  { id: 'r-2', title: 'GBP daily rate for 7 Sep 2026', text: '174.25 KES per 1 GBP' },
];
const show = () =>
  renderWithProviders(
    <RateSelectionProvider rates={RATES}>
      <RateSelectionBar />
      <SelectAllRates />
      {RATES.map((rate) => (
        <SelectRate key={rate.id} rateId={rate.id} title={rate.title} />
      ))}
    </RateSelectionProvider>,
  );
const box = (name: string) => screen.getByRole('checkbox', { name });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('RateSelection', () => {
  it('offers the decisions once a rate is chosen, and counts them', async () => {
    show();
    expect(screen.queryByRole('button')).toBeNull();
    await userEvent.click(box('Select GBP daily rate for 7 Sep 2026'));
    expect(screen.getByText('1 rate selected')).toBeInTheDocument();
    expect(box('Select all rates you can decide')).toBePartiallyChecked();
    await userEvent.click(box('Select all rates you can decide'));
    expect(screen.getByText('2 rates selected')).toBeInTheDocument();
    await userEvent.click(box('Select all rates you can decide'));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('approves what it lists, then chooses nothing', async () => {
    approve.mockResolvedValue({ ok: true });
    show();
    await userEvent.click(box('Select all rates you can decide'));
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/174\.25 KES per 1 GBP/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('2 exchange rates approved')).toBeInTheDocument();
    expect(approve.mock.calls[0]?.[1].get('rateIds')).toBe('["r-1","r-2"]');
    expect(
      await screen.findByRole('checkbox', { name: 'Select GBP daily rate for 7 Sep 2026' }),
    ).not.toBeChecked();
  });

  it('says which rate was refused, and keeps the choice', async () => {
    reject.mockResolvedValue({
      ok: false,
      formError: 'This rate has already been decided. Refresh the page to see it.',
      fieldErrors: {},
      code: 'accounting.exchange_rate_not_pending',
      requestId: null,
      field: 'rate_ids[1]',
    });
    show();
    await userEvent.click(box('Select all rates you can decide'));
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.type(
      within(dialog).getByRole('textbox', { name: /Reason for rejecting/ }),
      'Wrong day',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => {
      expect(dialog).toHaveTextContent(
        'None were decided. GBP daily rate for 7 Sep 2026: This rate has already been decided.',
      );
    });
  });
});
