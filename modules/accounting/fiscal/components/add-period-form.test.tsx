import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { AddPeriodForm } from './add-period-form';

const { addFiscalPeriodAction } = vi.hoisted(() => ({
  addFiscalPeriodAction: vi.fn(),
}));
vi.mock('../fiscal-actions', () => ({
  addFiscalPeriodAction: (...args: unknown[]) => addFiscalPeriodAction(...args) as unknown,
}));

const YEAR_ID = '11111111-1111-4111-8111-111111111111';

describe('AddPeriodForm', () => {
  beforeEach(() => {
    addFiscalPeriodAction.mockReset();
  });

  it('pre-fills the start date with the next slot', () => {
    renderWithProviders(
      <AddPeriodForm
        yearId={YEAR_ID}
        defaultStartDate="2026-04-01"
        contextOrganisationId="org-1"
        cancelHref={`/accounting/fiscal/${YEAR_ID}`}
      />,
    );

    expect(screen.getByLabelText(/^Starts/)).toHaveValue('2026-04-01');
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Ends/)).toHaveValue('');
  });
});
