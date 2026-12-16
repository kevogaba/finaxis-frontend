import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { ApplicationContext } from '@/config/application-context';
import { ApplicationContextProvider } from './organization-context';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const { GlobalSearch } = await import('./global-search');

const CONTEXT: ApplicationContext = {
  module: { id: 'administration', name: 'Administration' },
  organization: { id: 'org-1', name: 'Acme Bank' },
  branch: null,
};

function renderSearch(canOpenMembers = true, context: ApplicationContext = CONTEXT) {
  const ui = (value: ApplicationContext) => (
    <ApplicationContextProvider value={value}>
      <GlobalSearch canOpenMembers={canOpenMembers} />
    </ApplicationContextProvider>
  );
  const view = renderWithProviders(ui(context));
  return {
    rerender: (value: ApplicationContext) => {
      view.rerender(ui(value));
    },
  };
}

const HIT = (id: string, label: string, secondary: string) => ({
  id,
  label,
  status: 'ACTIVE',
  secondary,
});
const ANSWER = {
  users: [HIT('u1', 'Grace Hopper', 'grace@example.test')],
  memberships: [HIT('m1', 'Grace Hopper', 'STAFF_MEMBER')],
};

function answer(status: number, body: unknown) {
  return Promise.resolve(Response.json(body, { status }));
}

describe('GlobalSearch', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const field = () => {
    const [first] = screen.getAllByRole('combobox', { name: 'Search the institution' });
    if (!first) throw new Error('The search box is not rendered.');
    return first;
  };

  // jsdom matches no `min-width` query, so the bar's field is hidden and the icon's dialog is the box.
  async function openDialog(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Search the institution' }));
  }

  it('waits for two characters, then shows grouped hits', async () => {
    fetchMock.mockImplementation(() => answer(200, ANSWER));
    const user = userEvent.setup();
    renderSearch();
    await openDialog(user);
    await user.type(field(), 'g');
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(field(), 'ra');
    expect(await screen.findByText('People')).toBeInTheDocument();
    expect(screen.getByText('Members')).toBeInTheDocument();
    expect(screen.getByText('grace@example.test')).toBeInTheDocument();
    // One request for the settled text, not one per keystroke.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('/api/tenant/search?q=gra');
  });

  it('opens the chosen record', async () => {
    fetchMock.mockImplementation(() => answer(200, ANSWER));
    const user = userEvent.setup();
    renderSearch();
    await openDialog(user);
    await user.type(field(), 'gra');
    await user.click(await screen.findByText('grace@example.test'));
    expect(push).toHaveBeenCalledWith('/admin/users/u1');
  });

  it('says so when nothing matches', async () => {
    fetchMock.mockImplementation(() => answer(200, { users: [] }));
    const user = userEvent.setup();
    renderSearch();
    await openDialog(user);
    await user.type(field(), 'zz');
    expect(await screen.findByText('No matches')).toBeInTheDocument();
  });

  it('explains a failure and a refusal without the backend text', async () => {
    fetchMock.mockImplementationOnce(() => answer(502, { code: null, requestId: null }));
    const user = userEvent.setup();
    renderSearch();
    await openDialog(user);
    await user.type(field(), 'gr');
    expect(await screen.findByText("Search isn't available right now.")).toBeInTheDocument();
    fetchMock.mockImplementationOnce(() => answer(403, { code: 'forbidden', requestId: null }));
    await user.type(field(), 'a');
    await waitFor(() => {
      expect(screen.getByText("You can't search in this context.")).toBeInTheDocument();
    });
  });

  it('shows no earlier list while a newer text is still being searched', async () => {
    let finishSecond: (response: Response) => void = () => undefined;
    fetchMock
      .mockImplementationOnce(() => answer(200, ANSWER))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finishSecond = resolve;
          }),
      );
    const user = userEvent.setup();
    renderSearch();
    await openDialog(user);
    await user.type(field(), 'gra');
    expect(await screen.findByText('grace@example.test')).toBeInTheDocument();
    await user.type(field(), 'c');
    await waitFor(() => {
      expect(screen.queryByText('grace@example.test')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Searching…')).toBeInTheDocument();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    finishSecond(Response.json({ users: [] }));
    expect(await screen.findByText('No matches')).toBeInTheDocument();
  });

  it('closes the list on Escape and opens it again when typing resumes', async () => {
    fetchMock.mockImplementation(() => answer(200, ANSWER));
    const user = userEvent.setup();
    renderSearch();
    await openDialog(user);
    await user.type(field(), 'gra');
    expect(await screen.findByText('grace@example.test')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByText('grace@example.test')).not.toBeInTheDocument();
    });
    await user.type(field(), 'c');
    expect(await screen.findByText('grace@example.test')).toBeInTheDocument();
  });

  it('starts over when the institution or branch changes', async () => {
    fetchMock.mockImplementation(() => answer(200, ANSWER));
    const user = userEvent.setup();
    const { rerender } = renderSearch();
    await openDialog(user);
    await user.type(field(), 'gra');
    expect(await screen.findByText('grace@example.test')).toBeInTheDocument();
    rerender({ ...CONTEXT, organization: { id: 'org-2', name: 'Other Bank' } });
    await waitFor(() => {
      expect(screen.queryByText('grace@example.test')).not.toBeInTheDocument();
    });
    // The dialog stays open on a fresh box.
    expect(field()).toHaveValue('');
  });

  it('lists a member the caller may not open without letting them choose it', async () => {
    fetchMock.mockImplementation(() => answer(200, ANSWER));
    const user = userEvent.setup();
    renderSearch(false);
    await openDialog(user);
    await user.type(field(), 'gra');
    const member = await screen.findByText(/Staff member · needs user access/);
    expect(member.closest('[role="option"]')).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(push).not.toHaveBeenCalledWith(expect.stringContaining('by-membership'));
  });
});
