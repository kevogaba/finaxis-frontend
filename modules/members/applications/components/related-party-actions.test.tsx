import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';

type Action = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
const { removeRelatedParty } = vi.hoisted(() => ({ removeRelatedParty: vi.fn<Action>() }));
vi.mock('../application-actions', () => ({ removeRelatedParty }));

const { RelatedPartyActions } = await import('./related-party-actions');

const show = (nominee: boolean, proposes = false) =>
  renderWithProviders(
    <RelatedPartyActions
      draft={{ memberId: 'm-1', rowVersion: 4, proposes }}
      partyId="p-1"
      name="Baraka Sample"
      href="/members/m-1/edit/related-parties/nominee/p-1"
      nominee={nominee}
    />,
  );

describe('RelatedPartyActions', () => {
  it('gives a nominee’s share a way in of its own', () => {
    const { unmount } = show(true);
    expect(
      screen.getByRole('link', { name: 'Edit share and contact of Baraka Sample' }),
    ).toHaveAttribute('href', '/members/m-1/edit/related-parties/nominee/p-1/share');
    unmount();
    show(false);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('asks before it removes, and names the person by their id only', async () => {
    removeRelatedParty.mockResolvedValue({ ok: true });
    show(true);
    await userEvent.click(screen.getByRole('button', { name: 'Remove Baraka Sample' }));
    expect(removeRelatedParty).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(removeRelatedParty).toHaveBeenCalledOnce();
    });
    const sent = Object.fromEntries(removeRelatedParty.mock.calls[0]?.[1] ?? []);
    expect(sent).toMatchObject({ memberId: 'm-1', rowVersion: '4', partyId: 'p-1' });
    expect(JSON.stringify(sent)).not.toContain('Baraka');
  });

  it('takes somebody off a member’s record on a page, where the others are stated again', () => {
    show(true, true);
    expect(screen.getByRole('link', { name: 'Remove Baraka Sample' })).toHaveAttribute(
      'href',
      '/members/m-1/edit/related-parties/nominee/p-1/remove',
    );
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
  });
});
