import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { ActionResult } from '@/lib/api/action-result';

const { askSwitchOff, turnSwitchOn } = vi.hoisted(() => {
  const done = () =>
    vi.fn((_previous: ActionResult | null, _formData: FormData) =>
      Promise.resolve<ActionResult>({ ok: true }),
    );
  return { askSwitchOff: done(), turnSwitchOn: done() };
});
vi.mock('../switch-request-actions', () => ({ askSwitchOff, turnSwitchOn }));

const { GuardedSwitch } = await import('./guarded-switch');

const LABEL = 'Require a second person to decide on a member import';
const props = {
  settingKey: 'require_maker_checker_for_member_import',
  label: LABEL,
  checked: true,
  mayTurnOn: true,
  mayAskOff: true,
  pendingId: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GuardedSwitch', () => {
  it('asks somebody else to turn it off, with a reason', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GuardedSwitch {...props} />);
    await user.click(screen.getByRole('switch', { name: LABEL }));
    const dialog = screen.getByRole('dialog', { name: 'Ask to turn this check off?' });
    expect(within(dialog).getByText(/stays on until somebody else approves/)).toBeVisible();
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'One officer.');
    await user.click(within(dialog).getByRole('button', { name: 'Send request' }));
    await waitFor(() => {
      expect(askSwitchOff).toHaveBeenCalledTimes(1);
    });
    expect(askSwitchOff.mock.calls[0]?.[1].get('key')).toBe(props.settingKey);
  });

  it('turns on at once', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GuardedSwitch {...props} checked={false} />);
    await user.click(screen.getByRole('switch', { name: LABEL }));
    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    await waitFor(() => {
      expect(turnSwitchOn).toHaveBeenCalledTimes(1);
    });
  });

  it('moves focus to the request once it takes the switch away', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithProviders(<GuardedSwitch {...props} />);
    await user.click(screen.getByRole('switch', { name: LABEL }));
    await user.type(screen.getByRole('textbox', { name: /Reason/ }), 'One officer.');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    // The page can answer before the dialog has closed.
    rerender(<GuardedSwitch {...props} pendingId="1f000000" />);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Waiting for approval/ })).toHaveFocus();
    });
  });

  it('moves focus to the row once a check is on for good', async () => {
    const user = userEvent.setup();
    const row = (checked: boolean) => (
      <div role="group" aria-label="The row" tabIndex={-1}>
        <GuardedSwitch {...props} mayAskOff={false} checked={checked} />
      </div>
    );
    const { rerender } = renderWithProviders(row(false));
    await user.click(screen.getByRole('switch', { name: LABEL }));
    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    rerender(row(true));
    expect(screen.getByRole('group', { name: 'The row' })).toHaveFocus();
  });

  it('leaves focus alone where the switch was never used', () => {
    const { rerender } = renderWithProviders(<GuardedSwitch {...props} />);
    rerender(<GuardedSwitch {...props} pendingId="1f000000" />);
    expect(document.body).toHaveFocus();
  });

  it('links to the request that waits, and offers nothing else', () => {
    renderWithProviders(<GuardedSwitch {...props} pendingId="1f000000" />);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByRole('link', { name: /Waiting for approval to turn off/ })).toHaveAttribute(
      'href',
      '/admin/settings/requests/1f000000',
    );
  });

  it('leaves the switch out for who can’t change it', () => {
    renderWithProviders(<GuardedSwitch {...props} mayAskOff={false} />);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText('On')).toBeVisible();
  });

  it('keeps the switch out while nobody can say whether a request waits', () => {
    renderWithProviders(<GuardedSwitch {...props} pendingId={undefined} />);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText(/couldn’t check whether a request waits/)).toBeVisible();
    expect(screen.getByText('On')).toBeVisible();
  });
});
