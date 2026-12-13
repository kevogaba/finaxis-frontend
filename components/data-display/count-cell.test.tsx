import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { CountCell } from './count-cell';

describe('CountCell', () => {
  it('shows a count with thousands separators and no dash', () => {
    renderWithProviders(<CountCell value={1234} deniedLabel="Needs permission" />);
    expect(screen.getByText('1,234')).toBeInTheDocument();
    expect(screen.queryByText('—')).toBeNull();
  });

  it('shows a zero as 0, never as withheld', () => {
    renderWithProviders(<CountCell value={0} deniedLabel="Needs permission" />);
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows a withheld count as a dash named by the reason', async () => {
    renderWithProviders(<CountCell value={null} deniedLabel="Needs permission to view users" />);
    const dash = screen.getByRole('img', { name: 'Needs permission to view users' });
    expect(dash).toHaveTextContent('—');
    expect(dash).toHaveAttribute('tabindex', '0');
    await userEvent.hover(dash);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Needs permission to view users');
  });
});
