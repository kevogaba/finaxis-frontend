import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { ClosureDecisionOffer } from '../business-calendar-decision-rules';
import { BusinessCalendarDecisionActions } from './business-calendar-decision-actions';

const CLOSURE_ID = '1a700000-0000-4000-8000-000000000002';
const ORG = '11111111-1111-4111-8111-111111111111';
const PROPOSER_NOTE = 'You proposed this closure, so someone else must decide it.';

function renderActions(offers: readonly ClosureDecisionOffer[]) {
  renderWithProviders(
    <BusinessCalendarDecisionActions
      closureId={CLOSURE_ID}
      offers={offers}
      contextOrganisationId={ORG}
    />,
  );
}

const hidden = (root: ParentNode, name: string) =>
  root.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;

describe('BusinessCalendarDecisionActions', () => {
  it('keeps a blocked approval visible, disabled, with its reason said once under the buttons', () => {
    renderActions([
      { kind: 'approve', enabled: false, reason: PROPOSER_NOTE },
      { kind: 'reject', enabled: false, reason: PROPOSER_NOTE },
      { kind: 'withdraw', enabled: true, reason: null },
    ]);

    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeEnabled();
    expect(screen.getAllByText(PROPOSER_NOTE)).toHaveLength(1);
  });

  it('asks for a reason to reject, and sends the closure and organisation with it', async () => {
    renderActions([{ kind: 'reject', enabled: true, reason: null }]);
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
    renderActions([{ kind: 'cancel', enabled: true, reason: null }]);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Cancel closure' }));

    const dialog = screen.getByRole('alertdialog');
    expect(
      within(dialog).getByRole('textbox', { name: /Reason for cancelling/ }),
    ).toBeInTheDocument();
    expect(hidden(dialog, 'closureId')).toBe(CLOSURE_ID);
  });

  it('confirms an approval before it is sent, with the organisation', async () => {
    renderActions([{ kind: 'approve', enabled: true, reason: null }]);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    const dialog = screen.getByRole('dialog', { name: 'Approve this closure?' });
    expect(hidden(dialog, 'contextOrganisationId')).toBe(ORG);
  });
});
