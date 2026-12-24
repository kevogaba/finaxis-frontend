import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { RewrapKeysPanel } from './rewrap-keys-panel';

const { rewrapMock } = vi.hoisted(() => ({ rewrapMock: vi.fn() }));
vi.mock('../data-key-actions', () => ({
  rewrapDataKeys: (...args: unknown[]) => rewrapMock(...args) as unknown,
}));

async function runBatch(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole('button', { name: label }));
  const dialog = screen.getByRole('dialog');
  await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'New key');
  await user.click(within(dialog).getByRole('button', { name: label }));
}

const sentKey = (call: number) =>
  (rewrapMock.mock.calls[call]?.[1] as FormData).get('idempotencyKey');

beforeEach(() => {
  rewrapMock.mockReset();
});

describe('RewrapKeysPanel', () => {
  it('claims no count before a batch, then offers the next one until none remain', async () => {
    const user = userEvent.setup();
    rewrapMock
      .mockResolvedValueOnce({ ok: true, rewrapped: 500, remaining: 4 })
      .mockResolvedValueOnce({ ok: true, rewrapped: 4, remaining: 0 });
    renderWithProviders(<RewrapKeysPanel />);
    const status = within(screen.getByRole('region', { name: 'Re-wrap data keys' })).getByRole(
      'status',
    );
    expect(status).toBeEmptyDOMElement();

    await runBatch(user, 'Re-wrap keys');
    await waitFor(() => {
      expect(status).toHaveTextContent(
        '500 keys re-wrapped. 4 still use an earlier key-encryption key.',
      );
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    await runBatch(user, 'Re-wrap next batch');
    await waitFor(() => {
      expect(status).toHaveTextContent('Every key now uses the current key-encryption key.');
    });
    // Each batch is a change of its own: a repeated key would replay the first answer.
    expect(sentKey(1)).not.toBe(sentKey(0));
  });

  it('keeps the dialog and claims nothing when a batch is refused', async () => {
    const user = userEvent.setup();
    rewrapMock.mockResolvedValue({
      ok: false,
      formError: 'This batch was not re-wrapped.',
      fieldErrors: {},
      code: 'data_keys.unavailable',
      requestId: null,
    });
    renderWithProviders(<RewrapKeysPanel />);
    await runBatch(user, 'Re-wrap keys');
    expect(await screen.findByText('This batch was not re-wrapped.')).toBeVisible();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(/still uses? an earlier/)).toBeNull();
  });
});
