import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Act = (previous: unknown, formData: FormData) => Promise<unknown>;
const { submitReview, withdrawReview, approveReview, returnReview, pathname } = vi.hoisted(() => ({
  submitReview: vi.fn<Act>(),
  withdrawReview: vi.fn<Act>(),
  approveReview: vi.fn<Act>(),
  returnReview: vi.fn<Act>(),
  pathname: vi.fn(() => '/members/m-1/kyc-reviews'),
}));
vi.mock('../kyc-actions', () => ({ submitReview, withdrawReview, approveReview, returnReview }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: pathname,
}));

const { KycHeader } = await import('./kyc-header');

const props = {
  review: { id: 'r-1', rowVersion: 4 },
  member: { id: 'm-1', rowVersion: 7, displayName: 'Achieng Sample' },
  links: [
    { id: 'data-request', label: 'Record a data request', href: '/members/m-1/data-requests/new' },
  ],
  contextOrganisationId: 'org-1',
};
const sent = (act: typeof submitReview) => Object.fromEntries(act.mock.calls[0]?.[1] ?? []);

beforeEach(() => {
  vi.clearAllMocks();
  pathname.mockReturnValue('/members/m-1/kyc-reviews');
});

describe('KycHeader', () => {
  it('keeps the record’s own actions on every other tab', () => {
    pathname.mockReturnValue('/members/m-1');
    renderWithProviders(
      <KycHeader {...props} acts={['submit']}>
        <button type="button">The record’s own</button>
      </KycHeader>,
    );
    expect(screen.getByRole('button', { name: 'The record’s own' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit review' })).toBeNull();
  });

  it('submits the review from its tab, beside the data request', async () => {
    submitReview.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithProviders(
      <KycHeader {...props} acts={['submit']}>
        <button type="button">The record’s own</button>
      </KycHeader>,
    );
    expect(screen.queryByRole('button', { name: 'The record’s own' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'More actions for Achieng Sample' }));
    expect(screen.getByRole('menuitem', { name: 'Record a data request' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Submit review' }));
    const dialog = screen.getByRole('dialog', { name: 'Submit this review?' });
    await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
    await waitFor(() => {
      expect(submitReview).toHaveBeenCalledOnce();
    });
    expect(sent(submitReview)).toMatchObject({ memberId: 'm-1', reviewId: 'r-1', rowVersion: '4' });
    expect(await screen.findByText('Review submitted for approval')).toBeInTheDocument();
  });

  it('keeps the withdrawal in the menu for a submitter who may also decide', async () => {
    const user = userEvent.setup();
    renderWithProviders(<KycHeader {...props} acts={['approve', 'return', 'withdraw']} />);
    expect(screen.getByRole('button', { name: 'Return review' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More actions for Achieng Sample' }));
    expect(screen.getByRole('menuitem', { name: 'Record a data request' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Withdraw review' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Withdraw this review?' }),
    ).toBeInTheDocument();
  });

  it('still offers the status change this person could ask for', async () => {
    const user = userEvent.setup();
    renderWithProviders(<KycHeader {...props} acts={['approve']} statusAsk="SUSPEND" />);
    await user.click(screen.getByRole('button', { name: 'More actions for Achieng Sample' }));
    await user.click(screen.getByRole('menuitem', { name: 'Suspend member' }));
    expect(screen.getByRole('dialog', { name: 'Ask to suspend this member?' })).toBeInTheDocument();
  });

  it('approves or returns with a reason', async () => {
    returnReview.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithProviders(<KycHeader {...props} acts={['approve', 'return']} />);
    expect(screen.getByRole('button', { name: 'Approve review' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Return review' }));
    const dialog = screen.getByRole('dialog', { name: 'Return this review?' });
    await user.type(
      within(dialog).getByRole('textbox', { name: /What has to be corrected/ }),
      'The ID is blurred.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Return review' }));
    await waitFor(() => {
      expect(returnReview).toHaveBeenCalledOnce();
    });
    expect(sent(returnReview)).toMatchObject({ reason: 'The ID is blurred.' });
  });
});
