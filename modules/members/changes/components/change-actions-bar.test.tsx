import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { approveChange, rejectChange, withdrawChange } = vi.hoisted(() => ({
  approveChange: vi.fn<Act>(),
  rejectChange: vi.fn<Act>(),
  withdrawChange: vi.fn<Act>(),
}));
vi.mock('../change-actions', () => ({ approveChange, rejectChange, withdrawChange }));

const { ChangeActionsBar } = await import('./change-actions-bar');

const props = {
  change: { id: 'c-1', memberId: 'm-1', rowVersion: 2 },
  subject: 'Achieng Sample',
  numbers: [],
  country: 'KE',
  contextOrganisationId: 'org-1',
};
const sent = (act: typeof approveChange) => Object.fromEntries(act.mock.calls[0]?.[1] ?? []);

beforeEach(() => vi.clearAllMocks());

describe('ChangeActionsBar', () => {
  it('approves with the numbers typed again', async () => {
    approveChange.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithProviders(
      <ChangeActionsBar {...props} acts={['approve', 'reject']} numbers={['TAX_ID', 'PHONE']} />,
    );
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog', { name: 'Approve this change?' });
    expect(dialog).toHaveTextContent(/Read each number from its document/);
    await user.type(within(dialog).getByRole('textbox', { name: /Tax number/ }), 'A001');
    await user.type(within(dialog).getByRole('textbox', { name: /Phone/ }), '0700000199');
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => {
      expect(approveChange).toHaveBeenCalledOnce();
    });
    expect(sent(approveChange)).toMatchObject({
      changeId: 'c-1',
      memberId: 'm-1',
      rowVersion: '2',
      types: 'TAX_ID,PHONE',
      TAX_ID: 'A001',
      PHONE: '+254700000199',
    });
    expect(await screen.findByText('Change approved')).toBeInTheDocument();
  });

  it('keeps the withdrawal in the menu for a proposer who may also decide', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ChangeActionsBar {...props} acts={['approve', 'reject', 'withdraw']} />);
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More actions for Achieng Sample' }));
    await user.click(screen.getByRole('menuitem', { name: 'Withdraw change' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Withdraw this change?' }),
    ).toBeInTheDocument();
  });

  it('asks for no number when the change writes none', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ChangeActionsBar {...props} acts={['approve', 'reject']} />);
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog', { name: 'Approve this change?' });
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    expect(dialog).not.toHaveTextContent(/Read each number/);
  });

  it('rejects with a reason, and lets who proposed it take it back', async () => {
    rejectChange.mockResolvedValue({ ok: true });
    withdrawChange.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    const { rerender } = renderWithProviders(
      <ChangeActionsBar {...props} acts={['approve', 'reject']} />,
    );
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const reject = screen.getByRole('alertdialog', { name: 'Reject this change?' });
    await user.type(within(reject).getByRole('textbox', { name: /Reason/ }), 'Wrong name');
    await user.click(within(reject).getByRole('button', { name: 'Reject' }));
    await waitFor(() => {
      expect(rejectChange).toHaveBeenCalledOnce();
    });
    expect(sent(rejectChange)).toMatchObject({ reason: 'Wrong name' });

    rerender(<ChangeActionsBar {...props} acts={['withdraw']} />);
    await user.click(await screen.findByRole('button', { name: 'Withdraw change' }));
    const withdraw = screen.getByRole('alertdialog', { name: 'Withdraw this change?' });
    await user.click(within(withdraw).getByRole('button', { name: 'Withdraw change' }));
    await waitFor(() => {
      expect(withdrawChange).toHaveBeenCalledOnce();
    });
  });
});
