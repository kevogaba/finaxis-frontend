import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { ActionResult } from '@/lib/api/action-result';

const { openNext } = vi.hoisted(() => ({
  openNext: vi.fn<(previous: ActionResult | null, formData: FormData) => Promise<ActionResult>>(),
}));
vi.mock('../business-date-actions', () => ({
  startCloseOfBusiness: vi.fn(),
  completeCloseOfBusiness: vi.fn(),
  reopenBusinessDate: vi.fn(),
  advanceBusinessDate: vi.fn(),
  openNextBusinessDate: openNext,
}));

const { BusinessDateActions } = await import('./business-date-actions');

describe('BusinessDateActions: open next business date', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the dialog and its failure on screen when the refresh turns the date OPEN', async () => {
    openNext.mockResolvedValueOnce({
      ok: false,
      formError: 'The business date was reopened but not advanced. Retrying is safe.',
      fieldErrors: {},
      code: 'lifecycle.business_date_lock_timeout',
      requestId: 'req-1',
    });
    const user = userEvent.setup();
    const props = { currentDate: '2026-09-07' };
    const view = renderWithProviders(
      <BusinessDateActions
        {...props}
        actions={['business_date.open_next', 'business_date.reopen']}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Open next business date' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/New business date/), {
      target: { value: '2026-09-08' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Open next business date' }));
    expect(await within(dialog).findByText(/reopened but not advanced/)).toBeInTheDocument();

    // The server refresh now renders the OPEN action set, which has no open-next action.
    view.rerender(
      <BusinessDateActions {...props} actions={['cob.start', 'business_date.advance']} />,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/reopened but not advanced/)).toBeInTheDocument();

    // A retry that succeeds closes it, and then it is gone.
    openNext.mockResolvedValueOnce({ ok: true });
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Open next business date' }),
    );
    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
