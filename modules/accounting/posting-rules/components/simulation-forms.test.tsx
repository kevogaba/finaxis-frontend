import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { Simulation } from '../simulation';

const { actions } = vi.hoisted(() => ({
  actions: { previewVersionAction: vi.fn(), dryRunAction: vi.fn() },
}));
vi.mock('../simulation-actions', () => actions);

const { PreviewVersionForm } = await import('./preview-version-form');
const { DryRunForm } = await import('./dry-run-form');

const VERSION = '0c000000-0000-4000-8000-000000000002';
const leg = (side: string, fields: object = {}) => ({
  accountId: '0c000000-0000-4000-8000-0000000000aa',
  accountLabel: '1000 · Till',
  side,
  amount: '100.00',
  currencyCode: 'KES',
  narrative: null,
  reference: null,
  rate: null,
  functionalAmount: null,
  ...fields,
});
const simulation = (fields: Partial<Simulation> = {}): Simulation => ({
  legs: [leg('DEBIT'), leg('CREDIT')],
  problem: null,
  functionalCurrency: 'KES',
  otherCurrency: false,
  settles: false,
  version: null,
  ...fields,
});
const answer = (fields?: Partial<Simulation>) => ({ ok: true, simulation: simulation(fields) });
const sent = (mock: ReturnType<typeof vi.fn>, call = 0) =>
  (mock.mock.calls[call] as unknown[]).at(-1) as FormData;
const field = (name: RegExp) => screen.getByRole('textbox', { name });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PreviewVersionForm', () => {
  const show = () =>
    renderWithProviders(
      <PreviewVersionForm
        versionId={VERSION}
        prompts={[{ code: 'PAID', currencyCode: 'KES', needsReference: false }]}
        functionalCurrency="KES"
        usesRoles={false}
        mappingSets={null}
      />,
    );

  it('shows the lines, then says when the form no longer matches them, with a key per run', async () => {
    actions.previewVersionAction.mockResolvedValue(answer());
    const user = userEvent.setup();
    show();
    await user.type(field(/^Amount/), '100');
    const run = screen.getByText('Preview');
    await user.click(run);
    const lines = await screen.findByRole('table', { name: 'Lines' });
    expect(within(lines).getAllByText('1000 · Till')).toHaveLength(2);
    expect(within(lines).queryByText('Rate')).toBeNull();
    expect(screen.getByText(/Nothing was posted/)).toBeVisible();
    expect(screen.queryByText(/You changed the form/)).toBeNull();
    await user.type(field(/^Amount/), '0');
    expect(screen.getByText(/You changed the form/)).toBeVisible();
    await user.click(run);
    await waitFor(() => {
      expect(actions.previewVersionAction).toHaveBeenCalledTimes(2);
    });
    expect(sent(actions.previewVersionAction).get('idempotencyKey')).not.toBe(
      sent(actions.previewVersionAction, 1).get('idempotencyKey'),
    );
  });

  it('shows a problem above the lines, and the rate and value of a foreign one', async () => {
    actions.previewVersionAction.mockResolvedValue(
      answer({
        problem: "Debits and credits aren't equal.",
        settles: true,
        otherCurrency: true,
        legs: [
          leg('DEBIT'),
          leg('CREDIT', {
            currencyCode: 'USD',
            rate: '129.5000000000',
            functionalAmount: '12950.00',
          }),
        ],
      }),
    );
    const user = userEvent.setup();
    show();
    await user.type(field(/^Amount/), '100');
    await user.click(screen.getByText('Preview'));
    expect(await screen.findByText(/A posting would be refused\. Debits/)).toBeVisible();
    const lines = screen.getByRole('table', { name: 'Lines' });
    expect(within(lines).getByText('129.5')).toBeVisible();
    expect(within(lines).getByText(/12,950\.00/)).toBeVisible();
    expect(screen.getByText(/adds the realised gain or loss/)).toBeVisible();
    expect(screen.getByText(/for another currency/)).toBeVisible();
  });
});

describe('DryRunForm', () => {
  it('adds and removes amounts, and names the version that answered', async () => {
    actions.dryRunAction.mockResolvedValue(
      answer({
        version: { href: '/v', label: 'DEPOSIT, version 2' },
        functionalCurrency: null,
      }),
    );
    const user = userEvent.setup();
    const blank = { code: '', amount: '', currencyCode: 'KES', rate: '', positionReference: '' };
    renderWithProviders(
      <DryRunForm
        initial={{
          eventCode: 'SAVINGS_DEPOSIT',
          productClass: '',
          postingDate: '2026-09-07',
          facts: [blank],
        }}
        functionalCurrency="KES"
        mappingSets={{ sets: [], truncated: false }}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add amount' }));
    const second = screen.getByRole('group', { name: 'Amount 2' });
    await user.click(within(second).getByRole('button', { name: 'Remove' }));
    await user.type(field(/^Amount code/), 'deposit');
    await user.type(screen.getByRole('textbox', { name: /^Amount( \*|$)/ }), '100');
    await user.click(screen.getByText('Run'));
    expect(await screen.findByRole('link', { name: 'DEPOSIT, version 2' })).toBeVisible();
    expect(screen.queryByText(/You changed the form/)).toBeNull();
    // The organisation's currency is unknown here, and no leg has a rate.
    expect(screen.queryByText('Rate')).toBeNull();
    const formData = sent(actions.dryRunAction);
    expect(formData.get('eventCode')).toBe('SAVINGS_DEPOSIT');
    expect(formData.get('postingDate')).toBe('2026-09-07');
    expect(JSON.parse(formData.get('facts') as string)).toEqual([
      { ...blank, code: 'DEPOSIT', amount: '100' },
    ]);
  });
});
