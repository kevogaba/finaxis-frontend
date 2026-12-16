import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { AuditExportDialog } from './audit-export-dialog';

const props = {
  filters: { action: 'branch.update' },
  filterSummary: ['Action: Updated branch'],
  occurredFrom: '2026-09-04T00:00:00.000Z',
  occurredTo: '2026-09-07T23:59:59.999Z',
};

async function openDialog() {
  const user = userEvent.setup();
  renderWithProviders(<AuditExportDialog {...props} />);
  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  return user;
}

describe('AuditExportDialog', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('states the limits and the applied filters', async () => {
    await openDialog();
    expect(screen.getByRole('dialog', { name: 'Export audit events' })).toBeInTheDocument();
    expect(screen.getByText(/Up to 31 days and 10,000 events per file/)).toBeInTheDocument();
    expect(screen.getByText('Filters: Action: Updated branch')).toBeInTheDocument();
  });

  it('refuses a window over 31 days without calling the handler', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const user = await openDialog();
    // jsdom has no datetime-local typing: set the value as the browser would report it.
    fireEvent.change(screen.getByLabelText(/^From/), { target: { value: '2026-07-01T00:00' } });
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Keep the window to 31 days or less.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the filters with the window and names a refusal by its code', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(Response.json({ code: 'audit.export_too_large' }, { status: 400 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('More than 10,000 events match.');
    });
    const calls = fetchMock.mock.calls as unknown as string[][];
    const url = new URL(calls[0]?.[0] ?? '', 'http://localhost');
    expect(url.pathname).toBe('/api/tenant/audit-events/export');
    expect(url.searchParams.get('action')).toBe('branch.update');
    expect(url.searchParams.get('occurred_from')).toMatch(/^2026-09-0[34]T/);
    expect(url.searchParams.get('occurred_to')).toMatch(/Z$/);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('exports an untouched date exactly as applied, and rounds only what is edited', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ code: null }, { status: 502 })));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    const exact = {
      ...props,
      occurredFrom: '2026-09-04T00:00:30.000Z',
      occurredTo: '2026-09-05T00:01:15.250Z',
    };
    renderWithProviders(<AuditExportDialog {...exact} />);
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    const first = new URL(
      (fetchMock.mock.calls as unknown as string[][])[0]?.[0] ?? '',
      'http://x',
    );
    expect(first.searchParams.get('occurred_from')).toBe('2026-09-04T00:00:30.000Z');
    expect(first.searchParams.get('occurred_to')).toBe('2026-09-05T00:01:15.250Z');

    // Editing From rounds it to the minute; To, untouched, stays exact.
    fireEvent.change(screen.getByLabelText(/^From/), { target: { value: '2026-09-04T00:00' } });
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    const second = new URL(
      (fetchMock.mock.calls as unknown as string[][])[1]?.[0] ?? '',
      'http://x',
    );
    expect(second.searchParams.get('occurred_from')).toMatch(/:00\.000Z$/);
    expect(second.searchParams.get('occurred_to')).toBe('2026-09-05T00:01:15.250Z');
  });
});
