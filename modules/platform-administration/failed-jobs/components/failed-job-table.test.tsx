import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, waitFor, within } from '@/test/test-utils';

const { rerunJob, rerunKind } = vi.hoisted(() => ({ rerunJob: vi.fn(), rerunKind: vi.fn() }));
vi.mock('../failed-job-actions', () => ({
  rerunFailedJob: rerunJob,
  rerunFailedJobKind: rerunKind,
}));

const { FailedJobTable } = await import('./failed-job-table');

const JOB = {
  id: '1c000000-0000-4000-8000-000000000001',
  kind: 'SendWelcomeEmail',
  failure: 'MailSendException',
  failedAt: '2026-12-23T22:28:00Z',
  failures: 21,
};
const show = (canRerun = true) =>
  renderWithProviders(
    <FailedJobTable jobs={[JOB]} canRerun={canRerun} contextOrganisationId="org-1" />,
  );

beforeEach(() => {
  rerunJob.mockReset().mockResolvedValue({ ok: true });
  rerunKind.mockReset().mockResolvedValue({ ok: true, requeued: 1000, more: true });
});

describe('FailedJobTable', () => {
  it('shows what failed, why, when in UTC and how often', () => {
    show(false);
    const row = screen.getAllByRole('row')[1];
    expect(row).toHaveTextContent('Send a welcome email');
    expect(row).toHaveTextContent('SendWelcomeEmail');
    expect(row).toHaveTextContent('MailSendException');
    expect(row).toHaveTextContent('23 Dec 2026, 22:28 UTC');
    expect(row).toHaveTextContent('21');
    expect(screen.queryByRole('button', { name: /Run/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
  });

  it('runs one job again with a reason', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: /^Run again: Send a welcome email/ }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Reason/), 'Mail is back');
    await user.click(within(dialog).getByRole('button', { name: 'Run again' }));
    expect(await screen.findByText('Job queued to run again')).toBeInTheDocument();
    const sent = rerunJob.mock.calls[0]?.[1] as FormData;
    expect(sent.get('jobId')).toBe(JOB.id);
    expect(sent.get('reason')).toBe('Mail is back');
    expect(sent.get('contextOrganisationId')).toBe('org-1');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('runs the whole kind again, and says when more are left', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: /^Run all of this kind: Send a welcome/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('across all institutions');
    await user.type(within(dialog).getByLabelText(/Reason/), 'Mail is back');
    await user.click(within(dialog).getByRole('button', { name: 'Run all' }));
    const toast = await screen.findByText(/^1,000 jobs queued .* More of this kind/);
    expect(toast.closest('[role="alert"]')).toHaveClass('MuiAlert-colorWarning');
    expect((rerunKind.mock.calls[0]?.[1] as FormData).get('kind')).toBe('SendWelcomeEmail');
  });
});
