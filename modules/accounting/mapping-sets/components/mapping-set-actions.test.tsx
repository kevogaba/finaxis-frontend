import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { MappingSetActions } from './mapping-set-actions';

const { transitionMappingSetAction } = vi.hoisted(() => ({
  transitionMappingSetAction: vi.fn(),
}));
vi.mock('../mapping-actions', () => ({ transitionMappingSetAction }));

const show = (props: Partial<React.ComponentProps<typeof MappingSetActions>> = {}) =>
  renderWithProviders(
    <MappingSetActions
      setId="set-1"
      code="KE-1"
      rowVersion={3}
      actions={[{ action: 'approve', allowed: true }]}
      missingRoles={[]}
      mayCopy={false}
      {...props}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  transitionMappingSetAction.mockResolvedValue({ ok: true });
});

describe('MappingSetActions', () => {
  it('names the roles with no account before an approval, and sends the version shown', async () => {
    const user = userEvent.setup();
    show({ missingRoles: ['Cash', 'Clearing'] });
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      "2 roles have no account: Cash, Clearing. The platform doesn't check this.",
    );
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => {
      expect(transitionMappingSetAction).toHaveBeenCalledOnce();
    });
    const [id, action, , formData] = transitionMappingSetAction.mock.calls[0] as [
      string,
      string,
      unknown,
      FormData,
    ];
    expect([id, action, formData.get('rowVersion')]).toEqual(['set-1', 'approve', '3']);
  });

  it('shows no warning when every role has an account', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(within(await screen.findByRole('dialog')).queryByRole('alert')).toBeNull();
  });

  it('says that nothing checks what still uses a set before it is retired', async () => {
    const user = userEvent.setup();
    show({ actions: [{ action: 'retire', allowed: true }] });
    await user.click(screen.getByRole('button', { name: 'Retire' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent("doesn't check whether anything still uses it");
    expect(within(dialog).getByRole('textbox', { name: 'Reason' })).toBeRequired();
  });

  it('shows a blocked action disabled with its reason, and the copy link', () => {
    show({
      actions: [{ action: 'approve', allowed: false, reason: 'You prepared this set.' }],
      mayCopy: true,
    });
    expect(screen.getByRole('button', { name: 'Approve' })).toHaveAccessibleDescription(
      'You prepared this set.',
    );
    expect(screen.getByRole('link', { name: 'Copy to a new set' })).toHaveAttribute(
      'href',
      '/accounting/mapping-sets/new?from=set-1',
    );
  });
});
