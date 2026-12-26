import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { actions } = vi.hoisted(() => ({
  actions: {
    approveImport: vi.fn<Act>(),
    rejectImport: vi.fn<Act>(),
    withdrawImport: vi.fn<Act>(),
  },
}));
vi.mock('../import-actions', () => actions);
const { ImportHeaderActions } = await import('./import-header-actions');

const batch = { id: 'i-1', rowVersion: 2, memberCount: 40, flaggedCount: 3 };
const sent = (act: (typeof actions)['approveImport']) =>
  Object.fromEntries(act.mock.calls[0]?.[1] ?? []);

beforeEach(() => {
  vi.clearAllMocks();
  for (const act of Object.values(actions)) act.mockResolvedValue({ ok: true });
});

describe('ImportHeaderActions', () => {
  it.each([
    [{ memberCount: 2, flaggedCount: 1 }, '1 of them has warnings and needs a KYC review.'],
    [
      { memberCount: 1, flaggedCount: 1 },
      'The one member in the file is added to the register, or nobody if the file no longer passes its check. They have warnings and need a KYC review.',
    ],
  ])('speaks of one member as one: %o', async (counts, text) => {
    renderWithProviders(<ImportHeaderActions batch={{ ...batch, ...counts }} acts={['approve']} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Approve' }));
    expect(screen.getByRole('dialog', { name: 'Add these members?' })).toHaveTextContent(text);
  });

  it('approves the version shown, and says how many members it adds', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ImportHeaderActions batch={batch} acts={['approve', 'reject']} />);
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog', { name: 'Add these members?' });
    expect(dialog).toHaveTextContent('All 40 members in the file are added to the register');
    expect(dialog).toHaveTextContent('3 of them have warnings and need a KYC review.');
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => {
      expect(actions.approveImport).toHaveBeenCalledOnce();
    });
    expect(sent(actions.approveImport)).toMatchObject({ importId: 'i-1', rowVersion: '2' });
  });

  it('rejects with a reason, and says that the file goes', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ImportHeaderActions batch={batch} acts={['approve', 'reject']} />);
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Reject this import?' });
    expect(dialog).toHaveTextContent('uploaded copy of the file is destroyed');
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Wrong file');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => {
      expect(sent(actions.rejectImport)).toMatchObject({ reason: 'Wrong file' });
    });
  });

  it('withdraws', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ImportHeaderActions batch={batch} acts={['withdraw']} />);
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Withdraw this import?' });
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => {
      expect(actions.withdrawImport).toHaveBeenCalledOnce();
    });
  });
});
