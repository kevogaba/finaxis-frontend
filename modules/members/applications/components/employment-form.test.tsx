import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Save = (previous: unknown, formData: FormData) => Promise<unknown>;
const { saveEmployment } = vi.hoisted(() => ({ saveEmployment: vi.fn<Save>() }));
vi.mock('../application-actions', () => ({ saveEmployment }));

const { EmploymentForm } = await import('./employment-form');

const EMPLOYER = '2a000000-0000-4000-8000-000000000001';
const defaults = { employerId: '', payrollNumber: '', fromDate: '', toDate: '', others: [] };
const draft = { memberId: 'm-1', rowVersion: 4 };
const choices = {
  options: [{ value: EMPLOYER, label: 'Sample Tea Factory (TEA-01)' }],
  capped: true,
};
const closed = {
  ok: false,
  formError: 'No.',
  fieldErrors: {},
  code: 'member.employment_employer_unavailable',
  requestId: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  saveEmployment.mockResolvedValue(closed);
});

describe('EmploymentForm', () => {
  it('chooses the employer of a new one, and says when the list stops short', async () => {
    const user = userEvent.setup();
    renderWithProviders(<EmploymentForm draft={draft} defaults={defaults} choices={choices} />);
    expect(screen.getByText('Only the first 1 active employers are listed.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add employment' }));
    expect(
      await screen.findByText('Check the highlighted fields: Employer, First day.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: /Employer/ }));
    await user.click(await screen.findByRole('option', { name: 'Sample Tea Factory (TEA-01)' }));
    await user.type(screen.getByLabelText(/First day/), '2024-02-01');
    await user.click(screen.getByRole('button', { name: 'Add employment' }));
    await waitFor(() => {
      expect(saveEmployment).toHaveBeenCalledOnce();
    });
    expect(await screen.findByText('Choose another employer.')).toBeInTheDocument();
  });

  it('edits a recorded one without its employer, and says what a closed employer allows', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <EmploymentForm
        draft={draft}
        defaults={{ ...defaults, employerId: EMPLOYER, fromDate: '2015-01-01' }}
      />,
    );
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/the last day can only move earlier/)).toBeInTheDocument();
  });
});
