import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { ReportNotes } from './report-notes';

describe('ReportNotes', () => {
  it('shows each note as an info note, in order', () => {
    renderWithProviders(<ReportNotes notes={['First note.', 'Second note.']} />);

    const notes = screen.getAllByRole('note');
    expect(notes.map((note) => note.textContent)).toEqual(['First note.', 'Second note.']);
  });

  it('renders nothing for no notes', () => {
    renderWithProviders(<ReportNotes notes={[]} />);

    expect(screen.queryByRole('note')).toBeNull();
  });
});
