import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import { ProposeToleranceForm } from './propose-tolerance-form';

type Action = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
const { propose } = vi.hoisted(() => ({ propose: vi.fn<Action>() }));
vi.mock('../tolerance-actions', () => ({ proposeToleranceAction: propose }));

const show = (initialCurrency: string | null = null) =>
  renderWithProviders(
    <ProposeToleranceForm
      functionalCurrency="KES"
      initialCurrency={initialCurrency}
      contextOrganisationId="org-1"
      cancelHref="/accounting/exchange-rates/tolerances"
    />,
  );
const band = () => screen.getByRole('textbox', { name: 'Band in basis points' });
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Propose tolerance' }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ProposeToleranceForm', () => {
  it('shows the band as a percentage while it is typed, and sends the default', async () => {
    propose.mockResolvedValue({ ok: true });
    show();
    expect(screen.queryByRole('textbox', { name: 'Currency' })).toBeNull();
    await userEvent.type(band(), '125');
    expect(screen.getByText('That is 1.25% above or below the approved rate.')).toBeInTheDocument();
    await submit();
    await waitFor(() => {
      expect(propose).toHaveBeenCalledTimes(1);
    });
    const sent = propose.mock.calls[0]?.[1];
    expect(sent?.get('scope')).toBe('default');
    expect(sent?.get('bandBps')).toBe('125');
    expect(sent?.get('maxRateAgeDays')).toBe('0');
    expect(sent?.get('contextOrganisationId')).toBe('org-1');
  });

  it('starts on a replacement’s currency, and stops the functional one', async () => {
    show('USD');
    const currency = screen.getByRole('textbox', { name: 'Currency' });
    expect(currency).toHaveValue('USD');
    await userEvent.clear(currency);
    await userEvent.type(currency, 'KES');
    await userEvent.type(band(), '50');
    await submit();
    expect(
      await screen.findByText('KES is your functional currency, so it needs no tolerance.'),
    ).toBeInTheDocument();
    expect(propose).not.toHaveBeenCalled();
  });

  it('keeps what was typed after a refusal, and retries with the same key', async () => {
    propose.mockResolvedValue({
      ok: false,
      formError: 'Already waiting.',
      fieldErrors: {},
      code: 'accounting.exchange_rate_tolerance_pending',
      requestId: null,
    });
    show();
    await userEvent.type(band(), '50');
    await submit();
    expect(await screen.findByText('Already waiting.')).toBeInTheDocument();
    expect(band()).toHaveValue('50');
    await submit();
    await waitFor(() => {
      expect(propose).toHaveBeenCalledTimes(2);
    });
    const [first, second] = propose.mock.calls.map((call) => call[1].get('idempotencyKey'));
    expect(first).toBe(second);
  });
});
