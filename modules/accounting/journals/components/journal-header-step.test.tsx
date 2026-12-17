import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { renderWithProviders } from '@/test/test-utils';
import type { JournalFormValues } from '../journal-form-schema';
import { JournalHeaderStep } from './journal-header-step';

function Harness({ branchLabel = 'Head Office' }: { branchLabel?: string }) {
  const { control } = useForm<JournalFormValues>({
    defaultValues: {
      title: '',
      narrative: '',
      externalReference: '',
      transactionDate: '',
      valueDate: '',
      postingDate: '',
      lines: [],
    },
  });
  return <JournalHeaderStep control={control} branchLabel={branchLabel} />;
}

describe('JournalHeaderStep', () => {
  it('shows the branch read-only and labels every header field', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    expect(screen.getByText('Branch: Head Office')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Reason' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'External reference' })).toBeInTheDocument();
    expect(screen.getByLabelText('Transaction date')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Value date')).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Posting date')).toHaveAttribute('type', 'date');

    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Accrue rent');
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Accrue rent');
  });

  it('says so when the session is at All branches', () => {
    renderWithProviders(<Harness branchLabel="All branches (institution level)" />);

    expect(screen.getByText('Branch: All branches (institution level)')).toBeInTheDocument();
  });
});
