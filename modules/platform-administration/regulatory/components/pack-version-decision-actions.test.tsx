import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { VersionActKind } from '../pack-rules';
import { PackVersionDecisionActions } from './pack-version-decision-actions';

const PACK = '18000000-0000-4000-8000-000000000004';
const VERSION = '18100000-0000-4000-8000-000000000403';
const ORG = '11111111-1111-4111-8111-111111111111';

function renderActions(acts: readonly VersionActKind[]) {
  renderWithProviders(
    <PackVersionDecisionActions
      packId={PACK}
      versionId={VERSION}
      versionNumber={3}
      packName="Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)"
      acts={acts}
      editHref={`/platform-admin/regulatory-packs/${PACK}/versions/${VERSION}/edit`}
      contextOrganisationId={ORG}
    />,
  );
}

describe('PackVersionDecisionActions', () => {
  it('puts Approve beside Return, and Reject in the menu', async () => {
    const user = userEvent.setup();
    renderActions(['approve', 'return', 'reject']);

    expect(screen.getByRole('button', { name: 'Approve' })).toHaveClass('MuiButton-contained');
    expect(screen.getByRole('button', { name: 'Return to author' })).toHaveClass(
      'MuiButton-outlined',
    );
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'More actions for Version 3' }));
    await user.click(screen.getByRole('menuitem', { name: 'Reject' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Reject version 3?' });
    expect(within(dialog).getByRole('textbox', { name: /Reason for rejecting/ })).toBeRequired();
  });

  it('shows nothing when no act is open', () => {
    renderActions([]);

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('opens an approval that says which version and pack it acts on', async () => {
    const user = userEvent.setup();
    renderActions(['approve']);

    await user.click(screen.getByRole('button', { name: 'Approve' }));

    const dialog = await screen.findByRole('dialog', { name: 'Approve version 3?' });
    expect(within(dialog).getByText(/It is version 3 of Kenya specified/)).toBeInTheDocument();
  });

  it('links Edit beside Submit on a draft, with Withdraw in the menu', async () => {
    const user = userEvent.setup();
    renderActions(['submit', 'edit', 'withdraw']);

    expect(screen.getByRole('button', { name: 'Submit for approval' })).toHaveClass(
      'MuiButton-contained',
    );
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/platform-admin/regulatory-packs/${PACK}/versions/${VERSION}/edit`,
    );
    await user.click(screen.getByRole('button', { name: 'More actions for Version 3' }));
    expect(screen.getByRole('menuitem', { name: 'Withdraw' })).toBeVisible();
  });
});
