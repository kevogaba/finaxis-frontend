import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import type { UserSummary } from '@/modules/administration/users/user-contract';
import { renderWithProviders } from '@/test/test-utils';
import { accountScopeNote, OWN_ACCOUNT } from '../account-rules';
import { AccountRecord } from './account-record';

// The hero's client component imports these Server Actions; nothing here submits one.
vi.mock('../account-actions', () => ({
  deactivateAccount: vi.fn(),
  reactivateAccount: vi.fn(),
  suspendAccount: vi.fn(),
}));

// Lettered, so its upper case differs from it.
const ESI = '17000000-0000-4000-8000-0000000000a7';
const ORG = '00000000-0000-0000-0000-000000000000';
const ALL_CODES = ['user.view', 'user.suspend', 'user.activate', 'user.deactivate'];

const USER: UserSummary = {
  id: ESI,
  username: 'esi.mensah',
  email: 'esi.mensah@acme.example',
  displayName: 'Esi Mensah',
  userStatus: 'ACTIVE',
  membershipStatus: 'ACTIVE',
  membershipId: '20000000-0000-4000-8000-000000000001',
  membershipType: 'STAFF',
  createdAt: '2026-07-01T08:00:00Z',
  membershipCreatedAt: '2026-07-01T08:00:00Z',
  createdBy: null,
};

interface Setup {
  user?: Partial<UserSummary>;
  permissions?: readonly string[];
  signedInUserId?: string | null;
}

function show({ user = {}, permissions = ALL_CODES, signedInUserId = null }: Setup = {}) {
  return renderWithProviders(
    <AccountRecord
      user={{ ...USER, ...user }}
      back={{ href: '/platform-admin/tenants/t/users', label: 'Back to users' }}
      eyebrow="Platform administration · User in Acme SACCO"
      membershipLabel="Membership in Acme SACCO"
      holder={{ permissions }}
      signedInUserId={signedInUserId}
      contextOrganisationId={ORG}
    />,
  );
}

/** The value beside a fact's label in the description list. */
function fact(label: string): HTMLElement {
  const term = screen.getByText(label, { selector: 'dt' });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`No value for ${label}`);
  return value;
}

/** The header menu's items; none without a menu. Leaves the menu open. */
async function menuItems(): Promise<(string | null)[]> {
  const more = screen.queryByRole('button', { name: 'More actions for Esi Mensah' });
  if (!more) return [];
  await userEvent.setup().click(more);
  return screen.getAllByRole('menuitem').map((item) => item.textContent);
}

describe('AccountRecord', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('names the person in the h1 and words both chips', () => {
    show();

    expect(screen.getByRole('heading', { level: 1, name: 'Esi Mensah' })).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText('Account active')).toBeVisible();
    expect(screen.getByText('Membership active')).toBeVisible();
    expect(screen.getByText('esi.mensah · esi.mensah@acme.example')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to users' })).toHaveAttribute(
      'href',
      '/platform-admin/tenants/t/users',
    );
  });

  it('shows the institution scope note and the membership label it is given', () => {
    show();

    expect(screen.getByRole('note')).toHaveTextContent(accountScopeNote('institution'));
    expect(screen.getByText('Membership in Acme SACCO', { selector: 'dt' })).toBeVisible();
    expect(fact('Membership in Acme SACCO')).toHaveTextContent('Active');
  });

  it('offers the actions by status and code in the menu, and only the account link without a code', async () => {
    const { unmount } = show();
    expect(await menuItems()).toEqual(['View account', 'Suspend account', 'Deactivate account']);
    unmount();

    // `user.view` alone shows the record: the link, no action, and nothing about actions.
    show({ permissions: ['user.view'] });
    expect(screen.getByRole('link', { name: 'View account' })).toHaveAttribute(
      'href',
      `/platform-admin/users/${ESI}`,
    );
    expect(await menuItems()).toEqual([]);
    expect(screen.queryByText(OWN_ACCOUNT)).toBeNull();
  });

  it('makes Reactivate the one lifecycle action of a suspended account', async () => {
    show({ user: { userStatus: 'SUSPENDED' } });

    expect(screen.getByRole('button', { name: 'Reactivate account' })).toBeEnabled();
    expect(await menuItems()).toEqual(['View account']);
  });

  it('offers no lifecycle action on a deactivated account, whose status says why', async () => {
    show({ user: { userStatus: 'DEACTIVATED' } });

    expect(screen.getAllByText('Account deactivated')[0]).toBeVisible();
    expect(screen.queryByRole('button', { name: /account$/ })).toBeNull();
    expect(await menuItems()).toEqual([]);
  });

  it('offers no Suspend or Deactivate on your own record, comparing ids in one case, and says why', async () => {
    show({ signedInUserId: ESI.toUpperCase() });

    expect(screen.getAllByText(OWN_ACCOUNT)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /account$/ })).toBeNull();
    expect(await menuItems()).toEqual([]);
  });

  it.each([
    ["another person's account", '17000000-0000-4000-8000-0000000000ef'],
    ["an account when the signed-in person can't be told", null],
  ])('leaves %s actionable', async (_case, signedInUserId) => {
    show({ signedInUserId });

    expect(await menuItems()).toContain('Suspend account');
    expect(screen.queryByText(OWN_ACCOUNT)).toBeNull();
  });

  it('words a provisioning account', () => {
    show({ user: { userStatus: 'PROVISIONING_IDP', membershipStatus: 'PENDING_APPROVAL' } });

    expect(fact('Account')).toHaveTextContent('Provisioning identity');
    expect(within(fact('Membership in Acme SACCO')).getByText('Pending approval')).toBeVisible();
    expect(screen.queryByText(/idp/i)).toBeNull();
  });
});
