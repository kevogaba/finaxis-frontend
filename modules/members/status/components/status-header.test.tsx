import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { actions, pathname } = vi.hoisted(() => ({
  actions: {
    askStatusChange: vi.fn<Act>(),
    approveStatusChange: vi.fn<Act>(),
    rejectStatusChange: vi.fn<Act>(),
    withdrawStatusChange: vi.fn<Act>(),
  },
  pathname: vi.fn(() => '/members/m-1/status-changes'),
}));
vi.mock('../status-actions', () => actions);
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: pathname,
}));

const { StatusHeader } = await import('./status-header');

const props = {
  request: { id: 's-1', kind: 'SUSPEND', rowVersion: 4 },
  member: { id: 'm-1', rowVersion: 9, displayName: 'Achieng Sample' },
  ask: null,
  contextOrganisationId: 'org-1',
};
const sent = (act: (typeof actions)['askStatusChange']) =>
  Object.fromEntries(act.mock.calls[0]?.[1] ?? []);

beforeEach(() => {
  vi.clearAllMocks();
  pathname.mockReturnValue('/members/m-1/status-changes');
  for (const act of Object.values(actions)) act.mockResolvedValue({ ok: true });
});

describe('StatusHeader', () => {
  it('keeps the record’s own actions on every other tab', () => {
    pathname.mockReturnValue('/members/m-1');
    renderWithProviders(
      <StatusHeader {...props} acts={['approve', 'reject']}>
        <button type="button">The record’s own</button>
      </StatusHeader>,
    );
    expect(screen.getByRole('button', { name: 'The record’s own' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve request' })).toBeNull();
  });

  it('approves on the request’s version, saying what it does', async () => {
    const user = userEvent.setup();
    renderWithProviders(<StatusHeader {...props} acts={['approve', 'reject']} />);
    await user.click(screen.getByRole('button', { name: 'Approve request' }));
    const dialog = screen.getByRole('dialog', { name: 'Suspend this member?' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve request' }));
    await waitFor(() => {
      expect(actions.approveStatusChange).toHaveBeenCalledOnce();
    });
    expect(sent(actions.approveStatusChange)).toMatchObject({
      memberId: 'm-1',
      requestId: 's-1',
      rowVersion: '4',
    });
  });

  it('rejects with a reason', async () => {
    const user = userEvent.setup();
    renderWithProviders(<StatusHeader {...props} acts={['approve', 'reject']} />);
    await user.click(screen.getByRole('button', { name: 'Reject request' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Reject this request?' });
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Not proven.');
    await user.click(within(dialog).getByRole('button', { name: 'Reject request' }));
    await waitFor(() => {
      expect(actions.rejectStatusChange).toHaveBeenCalledOnce();
    });
    expect(sent(actions.rejectStatusChange)).toMatchObject({ reason: 'Not proven.' });
  });

  it('asks for the next change on the member’s version', async () => {
    const user = userEvent.setup();
    renderWithProviders(<StatusHeader {...props} request={null} acts={[]} ask="LIFT" />);
    await user.click(screen.getByRole('button', { name: 'Lift suspension' }));
    const dialog = screen.getByRole('dialog', { name: 'Ask to lift this suspension?' });
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'It was cleared.');
    await user.click(within(dialog).getByRole('button', { name: 'Send request' }));
    await waitFor(() => {
      expect(actions.askStatusChange).toHaveBeenCalledOnce();
    });
    expect(sent(actions.askStatusChange)).toMatchObject({
      memberId: 'm-1',
      kind: 'LIFT',
      rowVersion: '9',
    });
  });
});
