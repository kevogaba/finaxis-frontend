import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { BindingDecisionActions } from './binding-decision-actions';

const TENANT = '22222222-2222-4222-8222-222222222222';
const BINDING = '33333333-3333-4333-8333-333333333333';
const ORG = '11111111-1111-4111-8111-111111111111';

function renderActions() {
  renderWithProviders(
    <BindingDecisionActions tenantId={TENANT} bindingId={BINDING} contextOrganisationId={ORG} />,
  );
}

const hidden = (root: ParentNode, name: string) =>
  root.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;

describe('BindingDecisionActions', () => {
  it('asks for a reason to reject, and sends the institution, binding and organisation', async () => {
    renderActions();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Reject' }));

    const dialog = screen.getByRole('alertdialog');
    expect(
      within(dialog).getByRole('textbox', { name: /Reason for rejecting/ }),
    ).toBeInTheDocument();
    expect(hidden(dialog, 'tenantId')).toBe(TENANT);
    expect(hidden(dialog, 'bindingId')).toBe(BINDING);
    expect(hidden(dialog, 'contextOrganisationId')).toBe(ORG);
  });

  it('confirms an approval before it is sent', async () => {
    renderActions();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Approve this pack?')).toBeInTheDocument();
    expect(hidden(dialog, 'bindingId')).toBe(BINDING);
  });
});
