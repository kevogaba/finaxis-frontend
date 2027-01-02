import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { ActionResult } from '@/lib/api/action-result';
import { INSTITUTION_SCOPE } from '../business-calendar-form-rules';
import { BusinessCalendarProposeForm } from './business-calendar-propose-form';

const WEST = '22222222-2222-4222-8222-222222222222';
const ORG = '11111111-1111-4111-8111-111111111111';

const ok = (_previous: ActionResult | null, _formData: FormData): Promise<ActionResult> =>
  Promise.resolve({ ok: true });
const recorder = () => vi.fn(ok);

describe('BusinessCalendarProposeForm', () => {
  it('sets the closure date no earlier than the day after the business date', () => {
    renderWithProviders(
      <BusinessCalendarProposeForm
        scope={{ whole: true, branches: [], capped: false }}
        businessDate="07-09-2026"
        contextOrganisationId={ORG}
        action={ok}
      />,
    );
    expect(screen.getByLabelText(/^Closure date/)).toHaveAttribute('min', '2026-09-08');
  });

  it.each([
    'lifecycle.business_calendar_closure_date_not_future',
    'lifecycle.business_calendar_date_out_of_range',
  ])('names the closure date for the refusal %s', async (code) => {
    const refused = (): Promise<ActionResult> =>
      Promise.resolve({
        ok: false,
        formError: 'The date is not allowed.',
        fieldErrors: {},
        code,
        requestId: null,
      });
    renderWithProviders(
      <BusinessCalendarProposeForm
        scope={{ whole: true, branches: [], capped: false }}
        businessDate="07-09-2026"
        contextOrganisationId={ORG}
        action={refused}
      />,
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Closure date/), '2026-12-01');
    await user.type(screen.getByLabelText(/^Reason/), 'Year-end freeze');
    await user.click(screen.getByRole('button', { name: 'Propose closure' }));
    await waitFor(() => {
      expect(screen.getByLabelText(/^Closure date/)).toHaveAttribute('aria-invalid', 'true');
    });
  });

  it('says the branch list is capped when the index held more than it can read', () => {
    renderWithProviders(
      <BusinessCalendarProposeForm
        scope={{ whole: true, branches: [], capped: true }}
        businessDate="07-09-2026"
        contextOrganisationId={ORG}
        action={ok}
      />,
    );
    expect(screen.getByText(/Only the first 500 branches are listed/)).toBeInTheDocument();
  });

  it('offers the whole institution first, then each branch, to a tenant-wide proposer', async () => {
    renderWithProviders(
      <BusinessCalendarProposeForm
        scope={{ whole: true, branches: [{ value: WEST, label: 'Westlands' }], capped: false }}
        businessDate="07-09-2026"
        contextOrganisationId={ORG}
        action={ok}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Scope' }));
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Whole institution', 'Westlands']);
  });

  it('offers no whole-institution option to a branch-scoped proposer, and opens on its branch', async () => {
    renderWithProviders(
      <BusinessCalendarProposeForm
        scope={{ whole: false, branches: [{ value: WEST, label: 'Westlands' }], capped: false }}
        businessDate="07-09-2026"
        contextOrganisationId={ORG}
        action={ok}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Scope' })).toHaveTextContent('Westlands');
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Scope' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Westlands',
    ]);
  });

  it('names the field and keeps the form on a blank reason, sending nothing', async () => {
    const action = recorder();
    renderWithProviders(
      <BusinessCalendarProposeForm
        scope={{ whole: true, branches: [], capped: false }}
        businessDate="07-09-2026"
        contextOrganisationId={ORG}
        action={action}
      />,
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Closure date/), '2026-12-01');
    await user.click(screen.getByRole('button', { name: 'Propose closure' }));

    await waitFor(() => {
      expect(screen.getByLabelText(/^Reason/)).toHaveAttribute('aria-invalid', 'true');
    });
    expect(action).not.toHaveBeenCalled();
  });

  it('sends the chosen scope, date, reason, organisation and one key', async () => {
    const action = recorder();
    renderWithProviders(
      <BusinessCalendarProposeForm
        scope={{ whole: true, branches: [], capped: false }}
        businessDate="07-09-2026"
        contextOrganisationId={ORG}
        action={action}
      />,
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Closure date/), '2026-12-01');
    await user.type(screen.getByLabelText(/^Reason/), 'Year-end freeze');
    await user.click(screen.getByRole('button', { name: 'Propose closure' }));

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });
    const data = action.mock.calls[0]?.[1];
    expect(data?.get('scope')).toBe(INSTITUTION_SCOPE);
    expect(data?.get('closureDate')).toBe('2026-12-01');
    expect(data?.get('reason')).toBe('Year-end freeze');
    expect(data?.get('contextOrganisationId')).toBe(ORG);
    expect(data?.get('idempotencyKey')).toMatch(/^[0-9a-f-]{36}$/);
  });
});
