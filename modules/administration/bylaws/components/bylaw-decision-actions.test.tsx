import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { BylawDecision } from '../bylaw-rules';
import { BylawDecisionActions } from './bylaw-decision-actions';

const ID = '0195f2a0-1111-7000-8000-000000000001';
const ORG = '11111111-1111-4111-8111-111111111111';

function renderActions(decisions: readonly BylawDecision[]) {
  renderWithProviders(
    <BylawDecisionActions
      versionId={ID}
      subject="Version 2"
      decisions={decisions}
      contextOrganisationId={ORG}
    />,
  );
}

const hidden = (root: ParentNode, name: string) =>
  root.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;

describe('BylawDecisionActions', () => {
  it('offers the proposer the withdrawal alone', () => {
    renderActions(['withdraw']);
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Withdraw']);
  });

  it('keeps the withdrawal in the menu for a proposer who may also decide', async () => {
    renderActions(['approve', 'reject', 'withdraw']);
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More actions for Version 2' }));
    await user.click(screen.getByRole('menuitem', { name: 'Withdraw' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Withdraw this proposal?' }),
    ).toBeInTheDocument();
  });

  it('confirms an approval, saying what it does to the version before it', async () => {
    renderActions(['approve', 'reject']);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog', { name: 'Approve these by-laws?' });
    expect(within(dialog).getByText(/ends the day before/)).toBeInTheDocument();
    expect(hidden(dialog, 'versionId')).toBe(ID);
    expect(hidden(dialog, 'contextOrganisationId')).toBe(ORG);
  });

  it('asks for the reason of a rejection', async () => {
    renderActions(['approve', 'reject']);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByLabelText(/Reason for rejecting/)).toBeInTheDocument();
    expect(hidden(dialog, 'versionId')).toBe(ID);
  });
});
