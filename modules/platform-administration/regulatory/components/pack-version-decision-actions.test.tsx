import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { VersionOffer } from '../pack-rules';
import { PackVersionDecisionActions } from './pack-version-decision-actions';

const PACK = '18000000-0000-4000-8000-000000000004';
const VERSION = '18100000-0000-4000-8000-000000000403';
const ORG = '11111111-1111-4111-8111-111111111111';
const AUTHOR_NOTE = 'You proposed this version, so someone else must decide it.';

function renderActions(offers: readonly VersionOffer[]) {
  renderWithProviders(
    <PackVersionDecisionActions
      packId={PACK}
      versionId={VERSION}
      versionNumber={3}
      packName="Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)"
      offers={offers}
      editHref={`/platform-admin/regulatory-packs/${PACK}/versions/${VERSION}/edit`}
      contextOrganisationId={ORG}
    />,
  );
}

describe('PackVersionDecisionActions', () => {
  it('keeps a blocked decision visible, disabled, with its reason said once', () => {
    renderActions([
      { kind: 'approve', enabled: false, reason: AUTHOR_NOTE },
      { kind: 'return', enabled: false, reason: AUTHOR_NOTE },
      { kind: 'reject', enabled: false, reason: AUTHOR_NOTE },
    ]);

    const approve = screen.getByRole('button', { name: /Approve version 3/ });
    expect(approve).toBeDisabled();
    expect(approve).toHaveAccessibleDescription(AUTHOR_NOTE);
    expect(screen.getAllByText(AUTHOR_NOTE)).toHaveLength(1);
  });

  it('names each act by its version and pack, so the buttons are distinct', () => {
    renderActions([
      { kind: 'approve', enabled: true, reason: null },
      { kind: 'return', enabled: true, reason: null },
      { kind: 'reject', enabled: true, reason: null },
    ]);

    expect(
      screen.getByRole('button', { name: /Approve version 3 of Kenya specified/ }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: /Return to author version 3 of Kenya specified/ }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: /Reject version 3 of Kenya specified/ }),
    ).toBeEnabled();
  });

  it('opens an approval that says which version and pack it acts on', async () => {
    const user = userEvent.setup();
    renderActions([{ kind: 'approve', enabled: true, reason: null }]);

    await user.click(screen.getByRole('button', { name: /Approve version 3/ }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Approve version 3?')).toBeInTheDocument();
    expect(within(dialog).getByText(/It is version 3 of Kenya specified/)).toBeInTheDocument();
  });

  it('offers the edit link only when the draft can be edited', () => {
    renderActions([
      { kind: 'edit', enabled: true, reason: null },
      { kind: 'submit', enabled: true, reason: null },
      { kind: 'withdraw', enabled: true, reason: null },
    ]);

    expect(screen.getByRole('link', { name: /Edit version 3/ })).toHaveAttribute(
      'href',
      `/platform-admin/regulatory-packs/${PACK}/versions/${VERSION}/edit`,
    );
  });
});
