import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

const { downloadFile } = vi.hoisted(() => ({ downloadFile: vi.fn() }));
vi.mock('@/lib/download-file', () => ({ downloadFile }));

const { DocumentDownload } = await import('./document-download');

describe('DocumentDownload', () => {
  beforeEach(() => downloadFile.mockReset());

  it('saves the file, and names a refusal beside the button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DocumentDownload path="/x" name="Photo" fileName="photo" />);
    const button = screen.getByRole('button', { name: 'Download Photo' });
    downloadFile.mockResolvedValueOnce({ ok: false, status: 404, code: 'resource_not_found' });
    await user.click(button);
    expect(await screen.findByText(/replaced or removed/)).toBeInTheDocument();
    expect(downloadFile).toHaveBeenCalledWith('/x', 'photo');

    downloadFile.mockResolvedValueOnce({ ok: true });
    await user.click(button);
    expect(screen.queryByText(/replaced or removed/)).not.toBeInTheDocument();
  });

  it.each([
    [409, 'document_store.integrity_failed', /damaged/],
    [503, 'document_store.unavailable', /Try again in a few minutes/],
    [403, 'forbidden', /don't have access/],
    [429, 'rate_limit_exceeded', /Wait a minute/],
    [401, null, /session has ended/],
  ])('says what a %i %s means', async (status, code, message) => {
    const user = userEvent.setup();
    downloadFile.mockResolvedValueOnce({ ok: false, status, code });
    renderWithProviders(<DocumentDownload path="/x" name="Photo" fileName="photo" />);
    await user.click(screen.getByRole('button'));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
