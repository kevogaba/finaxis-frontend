import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { TrialBalanceExport } from './trial-balance-export';

const downloadFile = vi.hoisted(() => vi.fn());
vi.mock('@/lib/download-file', () => ({ downloadFile }));

const button = () => screen.getByRole('button', { name: 'Export CSV' });

describe('TrialBalanceExport', () => {
  beforeEach(() => {
    downloadFile.mockReset();
  });

  it("downloads the report's own span and branch", async () => {
    downloadFile.mockResolvedValue({ ok: true });
    renderWithProviders(
      <TrialBalanceExport query="from=2026-01-01&to=2026-01-31" includesClosing={false} />,
    );
    expect(screen.getByRole('group')).not.toHaveAccessibleDescription();
    await userEvent.click(button());
    expect(downloadFile).toHaveBeenCalledWith(
      '/api/tenant/accounting/trial-balance/export?from=2026-01-01&to=2026-01-31',
      'trial-balance.csv',
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says that the file includes closing journals when the page leaves them out', () => {
    renderWithProviders(<TrialBalanceExport query="" includesClosing />);
    expect(screen.getByRole('group', { name: 'Trial balance export' })).toHaveAccessibleDescription(
      'The file includes the closing journals.',
    );
  });

  it('names a refusal, and clears it on the next try', async () => {
    downloadFile.mockResolvedValueOnce({ ok: false, status: 429, code: 'rate_limit_exceeded' });
    downloadFile.mockResolvedValueOnce({ ok: true });
    renderWithProviders(<TrialBalanceExport query="" includesClosing={false} />);
    await userEvent.click(button());
    expect(await screen.findByRole('alert')).toHaveTextContent('Wait a minute');
    await userEvent.click(button());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
