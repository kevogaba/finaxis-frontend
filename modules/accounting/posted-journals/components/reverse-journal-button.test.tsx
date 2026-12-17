import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { ReversalDateRule } from '../posted-rules';
import { ReverseJournalButton } from './reverse-journal-button';

const { reverseJournalAction } = vi.hoisted(() => ({
  reverseJournalAction: vi.fn(),
}));
vi.mock('../reversal-actions', () => ({
  reverseJournalAction: (...args: unknown[]) => reverseJournalAction(...args) as unknown,
}));

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b30';
const ALLOWED = { allowed: true };
const NO_FIELD: ReversalDateRule = {
  field: false,
  min: '2026-09-01',
  max: '2026-09-07',
  businessDate: '2026-09-07',
};
const WITH_FIELD: ReversalDateRule = {
  field: true,
  min: '2026-08-01',
  max: '2026-09-07',
  businessDate: '2026-09-07',
};
const NAMED_FAILURE = {
  ok: false,
  formError: 'Check the highlighted fields and try again.',
  fieldErrors: {
    postingDate:
      "This date's fiscal period is closed. Choose a date in an open period, or leave it blank.",
  },
  code: 'accounting.fiscal_period_closed',
  requestId: null,
};

function renderButton(
  overrides: Partial<{
    state: { allowed: boolean; reason?: string; changeBranch?: boolean };
    date: ReversalDateRule;
  }> = {},
) {
  renderWithProviders(
    <ReverseJournalButton
      journalId={JOURNAL_ID}
      entryNumber="1001"
      state={overrides.state ?? ALLOWED}
      date={overrides.date ?? NO_FIELD}
      contextOrganisationId="org-1"
    />,
  );
}

describe('ReverseJournalButton', () => {
  beforeEach(() => {
    reverseJournalAction.mockReset();
  });

  it("renders R5's blocked button with a Change branch link", () => {
    renderButton({
      state: {
        allowed: false,
        reason: 'This journal was posted to Westlands. Select Westlands to reverse it.',
        changeBranch: true,
      },
    });

    expect(screen.getByRole('button', { name: 'Reverse' })).toBeDisabled();
    expect(
      screen.getByText('This journal was posted to Westlands. Select Westlands to reverse it.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change branch' })).toHaveAttribute(
      'href',
      '/select-context',
    );
  });

  it('requires a reason before submitting', async () => {
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole('button', { name: 'Reverse' }));
    const dialog = await screen.findByRole('alertdialog');
    const reason = within(dialog).getByRole('textbox', { name: 'Reason for the reversal' });
    expect(reason).toBeRequired();
    expect(reason).toHaveAttribute('minlength', '3');
    await user.click(within(dialog).getByRole('button', { name: 'Reverse journal' }));

    expect(reverseJournalAction).not.toHaveBeenCalled();
  });

  it('without the prior-period permission shows no date field and the business-date sentence', async () => {
    const user = userEvent.setup();
    renderButton({ date: NO_FIELD });

    await user.click(screen.getByRole('button', { name: 'Reverse' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).queryByRole('textbox', { name: 'Posting date' })).not.toBeInTheDocument();
    // The sentence closes the dialog's description, after the reversal's own sentence.
    expect(
      within(dialog).getByText(/It is dated today's business date \(Mon, 7 Sep 2026\)\.$/),
    ).toBeInTheDocument();
  });

  it('with the prior-period permission the date field carries min and max', async () => {
    const user = userEvent.setup();
    renderButton({ date: WITH_FIELD });

    await user.click(screen.getByRole('button', { name: 'Reverse' }));
    const dialog = await screen.findByRole('alertdialog');
    const date = within(dialog).getByLabelText('Posting date');
    expect(date).toHaveAttribute('type', 'date');
    expect(date).toHaveAttribute('min', '2026-08-01');
    expect(date).toHaveAttribute('max', '2026-09-07');
  });

  it('keeps the reason, the date and the key after a named failure and reuses the key on retry', async () => {
    const user = userEvent.setup();
    reverseJournalAction.mockResolvedValueOnce(NAMED_FAILURE).mockResolvedValueOnce({ ok: true });
    renderButton({ date: WITH_FIELD });

    await user.click(screen.getByRole('button', { name: 'Reverse' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Reason for the reversal' }),
      'Wrong period',
    );
    await user.type(within(dialog).getByLabelText('Posting date'), '2026-08-15');
    await user.click(within(dialog).getByRole('button', { name: 'Reverse journal' }));
    await waitFor(() => {
      expect(reverseJournalAction).toHaveBeenCalledTimes(1);
    });

    expect(
      await within(dialog).findByText(
        "This date's fiscal period is closed. Choose a date in an open period, or leave it blank.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Reason for the reversal' })).toHaveValue(
      'Wrong period',
    );
    expect(within(dialog).getByLabelText('Posting date')).toHaveValue('2026-08-15');

    await user.click(within(dialog).getByRole('button', { name: 'Reverse journal' }));
    await waitFor(() => {
      expect(reverseJournalAction).toHaveBeenCalledTimes(2);
    });
    const [first, second] = reverseJournalAction.mock.calls.map((call) => call[2] as FormData);
    expect(reverseJournalAction.mock.calls[0]?.[0]).toBe(JOURNAL_ID);
    expect(first?.get('reason')).toBe('Wrong period');
    expect(first?.get('postingDate')).toBe('2026-08-15');
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
  });

  it('toasts Journal reversed on success', async () => {
    const user = userEvent.setup();
    reverseJournalAction.mockResolvedValueOnce({ ok: true });
    renderButton();

    await user.click(screen.getByRole('button', { name: 'Reverse' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Reason for the reversal' }),
      'Wrong amount',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Reverse journal' }));

    expect(await screen.findByText('Journal reversed')).toBeInTheDocument();
  });
});
