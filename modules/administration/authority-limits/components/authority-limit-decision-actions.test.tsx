import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { DecisionKind } from '../authority-limit-decision-rules';
import { AuthorityLimitDecisionActions } from './authority-limit-decision-actions';

const LIMIT_ID = '0195f2a0-1111-7000-8000-000000000001';
const ORG = '11111111-1111-4111-8111-111111111111';

function renderActions(decisions: readonly DecisionKind[]) {
  renderWithProviders(
    <AuthorityLimitDecisionActions
      limitId={LIMIT_ID}
      subject="Loans officer"
      decisions={decisions}
      contextOrganisationId={ORG}
    />,
  );
}

const hidden = (root: ParentNode, name: string) =>
  root.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;

describe('AuthorityLimitDecisionActions', () => {
  it('offers only what is open: Withdraw alone for the proposer', () => {
    renderActions(['withdraw']);

    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Withdraw']);
  });

  it('puts Reject beside a filled Approve', () => {
    renderActions(['approve', 'reject']);

    expect(screen.getByRole('button', { name: 'Reject' })).toHaveClass('MuiButton-outlined');
    expect(screen.getByRole('button', { name: 'Approve' })).toHaveClass('MuiButton-contained');
  });

  it('offers reject with the reason kept on the record, and sends the organisation with it', async () => {
    renderActions(['approve', 'reject']);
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
    renderActions(['approve']);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    const dialog = screen.getByRole('dialog', { name: 'Approve this limit?' });
    expect(hidden(dialog, 'contextOrganisationId')).toBe(ORG);
  });
});
