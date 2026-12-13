import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { ActionResult } from '@/lib/api/action-result';

const { updatePlatformSetting, resetPlatformSetting } = vi.hoisted(() => ({
  updatePlatformSetting: vi.fn((_previous: ActionResult | null, _formData: FormData) =>
    Promise.resolve<ActionResult>({ ok: true }),
  ),
  resetPlatformSetting: vi.fn((_previous: ActionResult | null, _formData: FormData) =>
    Promise.resolve<ActionResult>({ ok: true }),
  ),
}));
vi.mock('../platform-setting-actions', () => ({ updatePlatformSetting, resetPlatformSetting }));

const { PlatformSettingActions } = await import('./platform-setting-actions');

const TENANT = '16000000-0000-4000-8000-000000000001';
const sent = (mock: typeof updatePlatformSetting, call = 0) => mock.mock.calls[call]?.[1];
const FAILED: ActionResult = {
  ok: false,
  formError: 'Some details weren’t accepted.',
  fieldErrors: {},
  code: 'conflict',
  requestId: null,
};

describe('PlatformSettingActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('edits the days with an optional reason, then toasts', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <PlatformSettingActions
        tenantId={TENANT}
        days={null}
        reset={false}
        contextOrganisationId="o"
      />,
    );
    expect(screen.queryByRole('button', { name: 'Reset to default' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit audit retention' });
    const days = within(dialog).getByRole('spinbutton', { name: /Days/ });
    expect(days).toBeRequired();
    expect(days).toHaveAttribute('min', '2555');
    expect(days).toHaveAttribute('max', '36500');
    expect(within(dialog).getByRole('textbox', { name: 'Reason (optional)' })).not.toBeRequired();
    await user.type(days, '3000');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updatePlatformSetting).toHaveBeenCalledTimes(1);
    });
    expect(sent(updatePlatformSetting)?.get('tenantId')).toBe(TENANT);
    expect(sent(updatePlatformSetting)?.get('value')).toBe('3000');
    expect(sent(updatePlatformSetting)?.get('contextOrganisationId')).toBe('o');
    expect(await screen.findByText('Audit retention updated')).toBeInTheDocument();
  });

  it('reuses the minted key on a retry, and mints a new one after a success', async () => {
    const user = userEvent.setup();
    updatePlatformSetting.mockResolvedValueOnce(FAILED);
    renderWithProviders(<PlatformSettingActions tenantId={TENANT} days="3000" reset />);

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit audit retention' });
    expect(within(dialog).getByRole('spinbutton', { name: /Days/ })).toHaveValue(3000);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(/weren’t accepted/)).toBeInTheDocument();
    // The failed submit keeps what was typed.
    expect(within(dialog).getByRole('spinbutton', { name: /Days/ })).toHaveValue(3000);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updatePlatformSetting).toHaveBeenCalledTimes(2);
    });
    const first = sent(updatePlatformSetting, 0)?.get('idempotencyKey');
    expect(first).toEqual(expect.any(String));
    expect(sent(updatePlatformSetting, 1)?.get('idempotencyKey')).toBe(first);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updatePlatformSetting).toHaveBeenCalledTimes(3);
    });
    expect(sent(updatePlatformSetting, 2)?.get('idempotencyKey')).not.toBe(first);
  });

  it('reuses its key when a reset is retried', async () => {
    const user = userEvent.setup();
    resetPlatformSetting.mockResolvedValueOnce(FAILED);
    renderWithProviders(<PlatformSettingActions tenantId={TENANT} days="3000" reset />);

    await user.click(screen.getByRole('button', { name: 'Reset to default' }));
    const dialog = screen.getByRole('dialog', { name: 'Reset audit retention?' });
    await user.click(within(dialog).getByRole('button', { name: 'Reset to default' }));
    expect(await within(dialog).findByText(/weren’t accepted/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reset to default' }));
    await waitFor(() => {
      expect(resetPlatformSetting).toHaveBeenCalledTimes(2);
    });
    expect(sent(resetPlatformSetting, 1)?.get('idempotencyKey')).toBe(
      sent(resetPlatformSetting, 0)?.get('idempotencyKey'),
    );
    expect(sent(resetPlatformSetting, 0)?.get('tenantId')).toBe(TENANT);
    expect(await screen.findByText('Audit retention reset to default')).toBeInTheDocument();
  });

  // I3: a successful Reset unmounts the Reset button and its dialog, so focus would fall to <body>.
  it('moves focus to Edit when a reset removes the stored value', async () => {
    const { rerender } = renderWithProviders(
      <PlatformSettingActions tenantId={TENANT} days="3000" reset />,
    );
    rerender(<PlatformSettingActions tenantId={TENANT} days={null} reset={false} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus();
    });
  });
});
