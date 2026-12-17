import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { JournalNumberJump } from './journal-number-jump';

describe('JournalNumberJump', () => {
  it('submits to /accounting/journals/find with the number', () => {
    const { container } = renderWithProviders(<JournalNumberJump defaultValue="1001" />);

    const form = container.querySelector('form');
    expect(form).toHaveAttribute('action', '/accounting/journals/find');
    const field = screen.getByRole('textbox', { name: 'Entry number' });
    expect(field).toHaveAttribute('name', 'number');
    expect(field).toHaveValue('1001');
    expect(screen.getByRole('button', { name: 'Go' })).toHaveAttribute('type', 'submit');
  });

  it('shows the error under the field, linked to it', () => {
    renderWithProviders(
      <JournalNumberJump error="No journal has the number 9999." defaultValue="9999" />,
    );

    const field = screen.getByRole('textbox', { name: 'Entry number' });
    expect(field).toHaveAttribute('aria-invalid', 'true');
    const message = screen.getByText('No journal has the number 9999.');
    expect(field).toHaveAccessibleDescription('No journal has the number 9999.');
    expect(message).toBeInTheDocument();
  });
});
