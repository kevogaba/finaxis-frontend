import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { CursorPaginationBar } from './cursor-pagination-bar';

// The real Next.js router is memoized; a fresh object per render breaks tests that assert on
// calls across re-renders. Return one stable router object from vi.hoisted instead.
const { push, router, search } = vi.hoisted(() => {
  const push = vi.fn();
  return { push, router: { push, replace: vi.fn(), refresh: vi.fn() }, search: { value: '' } };
});

const { pending } = vi.hoisted(() => ({ pending: { value: false } }));
vi.mock('./use-list-navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./use-list-navigation')>();
  return { ...actual, useListNavigationPending: () => pending.value };
});

vi.mock('next/navigation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/navigation')>();
  return {
    ...actual,
    usePathname: () => '/admin/audit',
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(search.value),
  };
});

/** The pushed URL's query, so assertions read values rather than encoding. */
function pushedQuery(): URLSearchParams {
  const url = new URL(String(push.mock.calls.at(-1)?.[0]), 'http://localhost');
  return url.searchParams;
}

describe('CursorPaginationBar', () => {
  beforeEach(() => {
    push.mockReset();
    pending.value = false;
    search.value = 'entityType=USER';
  });

  it('moves to the next page keeping filters and pushes the cursor trail', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CursorPaginationBar nextCursor="c1" shown={10} />);

    await user.click(screen.getByRole('button', { name: /next page/i }));
    const query = pushedQuery();
    expect(query.get('entityType')).toBe('USER');
    expect(query.get('cursor')).toBe('c1');
    expect(query.get('trail')).toBe('[""]');
  });

  it('goes back one page and drops that entry from the trail', async () => {
    const user = userEvent.setup();
    search.value = 'cursor=c2&trail=%5B%22%22%2C%22c1%22%5D';
    renderWithProviders(<CursorPaginationBar nextCursor="c3" shown={10} />);

    await user.click(screen.getByRole('button', { name: /previous page/i }));
    const query = pushedQuery();
    expect(query.get('cursor')).toBe('c1');
    expect(query.get('trail')).toBe('[""]');
  });

  it('disables both page buttons while a navigation is pending', () => {
    pending.value = true;
    search.value = 'cursor=c1&trail=%5B%22%22%5D';
    renderWithProviders(<CursorPaginationBar nextCursor="c2" shown={10} />);

    expect(screen.getByRole('button', { name: /previous page/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /next page/i })).toBeDisabled();
    pending.value = false;
  });

  it('disables Previous on the first page', () => {
    renderWithProviders(<CursorPaginationBar nextCursor="c1" shown={10} />);
    expect(screen.getByRole('button', { name: /previous page/i })).toBeDisabled();
  });

  it('disables Next when there is no next cursor', () => {
    renderWithProviders(<CursorPaginationBar nextCursor={null} shown={3} />);
    expect(screen.getByRole('button', { name: /next page/i })).toBeDisabled();
  });

  it('shows how many rows the page holds inside the pagination landmark', () => {
    renderWithProviders(<CursorPaginationBar nextCursor={null} shown={3} />);
    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByText('Showing 3')).toBeInTheDocument();
  });

  it('changes rows per page and returns to the first page', async () => {
    search.value = 'entityType=USER&cursor=c2&trail=%5B%22%22%2C%22c1%22%5D&size=10';
    const user = userEvent.setup();
    renderWithProviders(<CursorPaginationBar nextCursor="c3" shown={10} />);

    await user.click(screen.getByRole('combobox', { name: /rows per page/i }));
    await user.click(screen.getByRole('option', { name: '50' }));

    const query = pushedQuery();
    expect(query.get('entityType')).toBe('USER');
    expect(query.get('size')).toBe('50');
    expect(query.has('cursor')).toBe(false);
    expect(query.has('trail')).toBe(false);
  });

  it('treats a refused URL cursor as the first page: Previous is off and Next starts a clean trail', async () => {
    const user = userEvent.setup();
    search.value = 'cursor=bogus&trail=%5B%22%22%5D&entityType=USER';
    renderWithProviders(<CursorPaginationBar nextCursor="c1" shown={10} restart />);

    expect(screen.getByRole('button', { name: /previous page/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /next page/i }));
    const query = pushedQuery();
    expect(query.get('cursor')).toBe('c1');
    expect(query.get('trail')).toBe('[""]');
    expect(query.get('entityType')).toBe('USER');
  });

  it('without the prop Previous still pops the trail (regression)', async () => {
    const user = userEvent.setup();
    search.value = 'cursor=c2&trail=%5B%22%22%2C%22c1%22%5D';
    renderWithProviders(<CursorPaginationBar nextCursor="c3" shown={10} />);

    expect(screen.queryByRole('button', { name: /first page/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /previous page/i }));
    expect(pushedQuery().get('cursor')).toBe('c1');
  });

  it('withoutTrail shows First page, disabled on page one', () => {
    renderWithProviders(<CursorPaginationBar nextCursor="c1" shown={10} withoutTrail />);

    expect(screen.queryByRole('button', { name: /previous page/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /first page/i })).toBeDisabled();
  });

  it('First page drops cursor and trail', async () => {
    const user = userEvent.setup();
    search.value = 'entityType=USER&cursor=c2&trail=%5B%22%22%2C%22c1%22%5D';
    renderWithProviders(<CursorPaginationBar nextCursor="c3" shown={10} withoutTrail />);

    await user.click(screen.getByRole('button', { name: /first page/i }));
    const query = pushedQuery();
    expect(query.has('cursor')).toBe(false);
    expect(query.has('trail')).toBe(false);
    expect(query.get('entityType')).toBe('USER');
  });

  it('Next writes cursor without a trail', async () => {
    const user = userEvent.setup();
    search.value = 'entityType=USER&cursor=c1&trail=%5B%22%22%5D';
    renderWithProviders(<CursorPaginationBar nextCursor="c2" shown={10} withoutTrail />);

    await user.click(screen.getByRole('button', { name: /next page/i }));
    const query = pushedQuery();
    expect(query.get('cursor')).toBe('c2');
    expect(query.has('trail')).toBe(false);
    expect(query.get('entityType')).toBe('USER');
  });

  it('Next after restart starts from page one', async () => {
    const user = userEvent.setup();
    search.value = 'cursor=bogus&trail=%5B%22%22%2C%22x%22%5D&entityType=USER';
    renderWithProviders(<CursorPaginationBar nextCursor="c1" shown={10} withoutTrail restart />);

    expect(screen.getByRole('button', { name: /first page/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /next page/i }));
    const query = pushedQuery();
    expect(query.get('cursor')).toBe('c1');
    expect(query.has('trail')).toBe(false);
  });
});
