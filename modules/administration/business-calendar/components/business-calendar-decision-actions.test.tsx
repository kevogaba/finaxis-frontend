import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { ClosureDecisionKind } from '../business-calendar-decision-rules';
import { BusinessCalendarDecisionActions } from './business-calendar-decision-actions';

const CLOSURE_ID = '1a700000-0000-4000-8000-000000000002';
const ORG = '11111111-1111-4111-8111-111111111111';

function renderActions(decisions: readonly ClosureDecisionKind[]) {
  renderWithProviders(
    <BusinessCalendarDecisionActions
      closureId={CLOSURE_ID}
      subject="Closure on 12-10-2026"
      decisions={decisions}
      contextOrganisationId={ORG}
    />,
  );
}

const hidden = (root: ParentNode, name: string) =>
  root.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;

describe('BusinessCalendarDecisionActions', () => {
  it('offers only what is open: Withdraw alone for the proposer', () => {
    renderActions(['withdraw']);

    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Withdraw']);
  });

  it('puts Reject beside a filled Approve', () => {
    renderActions(['approve', 'reject']);

    expect(screen.getByRole('button', { name: 'Reject' })).toHaveClass('MuiButton-outlined');
    expect(screen.getByRole('button', { name: 'Approve' })).toHaveClass('MuiButton-contained');
  });

  it('asks for a reason to reject, and sends the closure and organisation with it', async () => {
    renderActions(['reject']);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Reject' }));

    const dialog = screen.getByRole('alertdialog');
    expect(
      within(dialog).getByRole('textbox', { name: /Reason for rejecting/ }),
    ).toBeInTheDocument();
    expect(hidden(dialog, 'closureId')).toBe(CLOSURE_ID);
    expect(hidden(dialog, 'contextOrganisationId')).toBe(ORG);
  });

  it('asks for a reason to cancel an approved closure', async () => {
    renderActions(['cancel']);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Cancel closure' }));

    const dialog = screen.getByRole('alertdialog');
    expect(
      within(dialog).getByRole('textbox', { name: /Reason for cancelling/ }),
    ).toBeInTheDocument();
    expect(hidden(dialog, 'closureId')).toBe(CLOSURE_ID);
  });

  it('confirms an approval before it is sent, with the organisation', async () => {
    renderActions(['approve']);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    const dialog = screen.getByRole('dialog', { name: 'Approve this closure?' });
    expect(hidden(dialog, 'contextOrganisationId')).toBe(ORG);
  });
});
