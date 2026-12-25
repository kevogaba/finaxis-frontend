import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import NextLink from '@/components/navigation/next-link';
import { renderWithProviders, screen, within } from '@/test/test-utils';
import { ModuleBoard, type BoardModule } from './module-board';

const MODULES: BoardModule[] = [
  {
    id: 'members',
    name: 'Members',
    description: 'The register and applications',
    href: '/members/register',
    links: [{ href: '/members/register', label: 'Register' }],
    line: '2 drafts you started',
    action: <NextLink href="/members/applications">Continue your drafts</NextLink>,
  },
  {
    id: 'accounting',
    name: 'Accounting',
    description: 'Ledger and reports',
    href: '/accounting',
    links: [{ href: '/accounting/journals', label: 'Posted journals' }],
    pageCount: 14,
    line: 'Ledger and reports',
    action: null,
  },
  {
    id: 'administration',
    name: 'Administration',
    description: 'Institution controls',
    href: '/admin',
    links: [],
    line: 'Institution controls',
    action: null,
  },
];

const show = () =>
  renderWithProviders(
    <>
      <h2 id="heading">Modules</h2>
      <ModuleBoard modules={MODULES} labelledBy="heading" />
    </>,
  );
const arrow = (name: string) => screen.getByRole('button', { name: `Quick links for ${name}` });

describe('ModuleBoard', () => {
  it('opens a module from its card and starts with every card closed', () => {
    show();
    expect(screen.getByRole('list', { name: 'Modules' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Members 2 drafts you started' })).toHaveAttribute(
      'href',
      '/members/register',
    );
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(arrow('Members')).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens one card at a time from its arrow, and closes it again', async () => {
    const user = userEvent.setup();
    show();

    await user.click(arrow('Members'));
    const members = screen.getByRole('group', { name: 'Quick links for Members' });
    expect(arrow('Members')).toHaveAttribute('aria-controls', members.id);
    expect(within(members).getAllByRole('link')[0]).toHaveTextContent('Continue your drafts');
    expect(within(members).queryByRole('link', { name: /^All/ })).not.toBeInTheDocument();

    await user.click(arrow('Accounting'));
    const accounting = screen.getByRole('group');
    expect(accounting).toHaveAccessibleName('Quick links for Accounting');
    expect(within(accounting).getByRole('link', { name: 'All 14 pages' })).toHaveAttribute(
      'href',
      '/accounting',
    );

    await user.click(arrow('Accounting'));
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  it('has no arrow where there is nothing to show', () => {
    show();
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });
});
