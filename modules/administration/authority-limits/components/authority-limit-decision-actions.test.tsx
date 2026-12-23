import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { DecisionOffer } from '../authority-limit-decision-rules';
import { AuthorityLimitDecisionActions } from './authority-limit-decision-actions';

const LIMIT_ID = '0195f2a0-1111-7000-8000-000000000001';
const ORG = '11111111-1111-4111-8111-111111111111';
const PROPOSER_NOTE = 'You proposed this limit, so someone else must decide it.';

function renderActions(offers: readonly DecisionOffer[]) {
  renderWithProviders(
    <AuthorityLimitDecisionActions
      limitId={LIMIT_ID}
      offers={offers}
      contextOrganisationId={ORG}
    />,
  );
}

const hidden = (root: ParentNode, name: string) =>
  root.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;

describe('AuthorityLimitDecisionActions', () => {
  it('keeps a blocked approval visible, disabled, with its reason said under the buttons', () => {
    renderActions([
      { kind: 'approve', enabled: false, reason: PROPOSER_NOTE },
      { kind: 'reject', enabled: false, reason: PROPOSER_NOTE },
    ]);

    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled();
    // Both decisions share one reason, said once.
    expect(screen.getAllByText(PROPOSER_NOTE)).toHaveLength(1);
  });

  it('offers reject with the reason kept on the record, and sends the organisation with it', async () => {
    renderActions([
      { kind: 'approve', enabled: true, reason: null },
      { kind: 'reject', enabled: true, reason: null },
    ]);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Reject' }));

    const dialog = screen.getByRole('alertdialog');
    expect(
      within(dialog).getByText(
        'It is closed without taking effect. The reason is kept on the record.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/told why/)).not.toBeInTheDocument();
    expect(hidden(dialog, 'limitId')).toBe(LIMIT_ID);
    expect(hidden(dialog, 'contextOrganisationId')).toBe(ORG);
  });

  it('sends the organisation with an approval as well', async () => {
    renderActions([{ kind: 'approve', enabled: true, reason: null }]);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    const dialog = screen.getByRole('dialog', { name: 'Approve this limit?' });
    expect(hidden(dialog, 'contextOrganisationId')).toBe(ORG);
  });
});
