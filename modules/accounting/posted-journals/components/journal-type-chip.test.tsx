import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { JournalTypeChip } from './journal-type-chip';

describe('JournalTypeChip', () => {
  it('names a standard, manual, reversal and revaluation entry', () => {
    renderWithProviders(
      <>
        <JournalTypeChip type="STANDARD" />
        <JournalTypeChip type="MANUAL" />
        <JournalTypeChip type="REVERSAL" />
        <JournalTypeChip type="REVALUATION" />
      </>,
    );

    expect(screen.getByText('Standard')).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
    expect(screen.getByText('Reversal')).toBeInTheDocument();
    expect(screen.getByText('FX revaluation')).toBeInTheDocument();
  });

  it('reads an entry type it does not know as Unknown (CODE)', () => {
    renderWithProviders(<JournalTypeChip type="SETTLEMENT" />);

    expect(screen.getByText('Unknown (SETTLEMENT)')).toBeInTheDocument();
  });
});
