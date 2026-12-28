import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, renderWithProviders, screen, waitFor, within } from '@/test/test-utils';
import type { MemberSummary } from '../../register/member-contract';
import type { SearchOutcome } from '../search-actions';

const { searchMembers } = vi.hoisted(() => ({ searchMembers: vi.fn() }));
vi.mock('../search-actions', () => ({ searchMembers }));

const { FindMember } = await import('./find-member');

const ORG = 'org-1';
const person = (displayName: string, id = 1): MemberSummary => ({
  erasedAt: null,
  id: `1e000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
  memberNumber: null,
  memberType: 'INDIVIDUAL',
  status: 'DRAFT',
  homeBranchId: '22222222-2222-4222-8222-222222222222',
  homeBranchName: 'Head Office',
  displayName,
  createdAt: '2026-01-12T08:30:00Z',
  submittedAt: null,
  rowVersion: 0,
});
const found = (names: string[], number = 0, totalItems = names.length): SearchOutcome => ({
  kind: 'found',
  members: names.map((name, index) => person(name, index + 1)),
  page: {
    number,
    size: 20,
    totalItems,
    totalPages: Math.ceil(totalItems / 20),
    hasNext: (number + 1) * 20 < totalItems,
    hasPrevious: number > 0,
  },
});

const show = (scoped = false) =>
  renderWithProviders(<FindMember contextOrganisationId={ORG} scoped={scoped} country="KE" />);
const choose = async (user: ReturnType<typeof userEvent.setup>, field: string, option: string) => {
  await user.click(screen.getByRole('combobox', { name: new RegExp(field) }));
  await user.click(screen.getByRole('option', { name: option }));
};
const search = () => screen.getByRole('button', { name: 'Search' });
/** The button takes no press while a search runs. */
const searchAgain = async (user: ReturnType<typeof userEvent.setup>) => {
  await waitFor(() => {
    expect(search()).toBeEnabled();
  });
  await user.click(search());
};

beforeEach(() => {
  searchMembers.mockReset();
});

describe('FindMember', () => {
  it('searches by name, and lists who was found with a link to the record', async () => {
    searchMembers.mockResolvedValueOnce(found(['Amina Draftee', 'Bakari Draftee']));
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'draftee{Enter}');

    expect(await screen.findByRole('link', { name: 'Amina Draftee' })).toHaveAttribute(
      'href',
      '/members/1e000000-0000-4000-8000-000000000001',
    );
    expect(screen.getByRole('status')).toHaveTextContent('2 members found');
    expect(searchMembers).toHaveBeenCalledExactlyOnceWith(
      ORG,
      { by: 'name', identifierType: 'NATIONAL_ID', value: 'draftee' },
      0,
    );
  });

  it('gives no field a name, so a submit before the page is ready puts nothing in the address', () => {
    const { container } = show();
    expect(container.querySelectorAll('[name]')).toHaveLength(0);
  });

  it('asks for the type of an identity number, and says that such a search is recorded', async () => {
    searchMembers.mockResolvedValueOnce(found([]));
    const user = userEvent.setup();
    show();
    expect(screen.queryByText(/recorded in the audit trail/)).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'sample');
    await choose(user, 'Search by', 'Identity number or contact');
    expect(screen.getByText(/recorded in the audit trail/)).toBeInTheDocument();
    // What was typed as a name is not carried into another kind of search.
    expect(screen.getByRole('textbox', { name: /National ID/ })).toHaveValue('');

    await choose(user, 'Type', 'Phone');
    await user.type(screen.getByRole('textbox', { name: /Phone/ }), '0700 000 101');
    await user.click(search());
    expect(await screen.findByText('No member found')).toBeInTheDocument();
    expect(searchMembers).toHaveBeenCalledWith(
      ORG,
      { by: 'identifier', identifierType: 'PHONE', value: '+254700000101' },
      0,
    );
  });

  it('names what is missing at the field, and sends nothing', async () => {
    show();
    await userEvent.setup().click(search());
    expect(await screen.findByText('Enter at least 3 characters of the name.')).toBeInTheDocument();
    expect(searchMembers).not.toHaveBeenCalled();
  });

  it('clears the results when the search changes', async () => {
    searchMembers.mockResolvedValueOnce(found(['Amina Draftee']));
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'draftee{Enter}');
    await screen.findByRole('link', { name: 'Amina Draftee' });
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 's');
    expect(screen.queryByRole('link', { name: 'Amina Draftee' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('drops the answer to a search that was changed while it ran', async () => {
    let answer: (outcome: SearchOutcome) => void = () => undefined;
    searchMembers.mockReturnValueOnce(
      new Promise<SearchOutcome>((resolve) => {
        answer = resolve;
      }),
    );
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'draftee{Enter}');
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 's');
    await act(async () => {
      answer(found(['Amina Draftee']));
      await Promise.resolve();
    });
    expect(screen.queryByRole('link', { name: 'Amina Draftee' })).not.toBeInTheDocument();
  });

  it('pages the same search', async () => {
    searchMembers
      .mockResolvedValueOnce(found(['Achieng Sample'], 0, 24))
      .mockResolvedValueOnce(found(['Zawadi Sample'], 1, 24));
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'sample{Enter}');
    const pages = await screen.findByRole('navigation', { name: 'Pagination' });
    await user.click(within(pages).getByRole('button', { name: /next page/i }));
    expect(await screen.findByRole('link', { name: 'Zawadi Sample' })).toBeInTheDocument();
    expect(searchMembers).toHaveBeenLastCalledWith(
      ORG,
      expect.objectContaining({ value: 'sample' }),
      1,
    );
  });

  it('says which page is shown, and keeps the page when the next one fails', async () => {
    searchMembers
      .mockResolvedValueOnce(found(['Achieng Sample'], 0, 24))
      .mockResolvedValueOnce({ kind: 'refused', field: null, message: 'Wait a minute.' })
      .mockResolvedValueOnce(found(['Zawadi Sample'], 1, 24));
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'sample{Enter}');
    const next = await screen.findByRole('button', { name: /next page/i });
    expect(screen.getByRole('status')).toHaveTextContent('24 members found, page 1 of 2');

    await user.click(next);
    const results = screen.getByRole('region', { name: 'Results' });
    expect(await within(results).findByRole('alert')).toHaveTextContent('Wait a minute.');
    expect(within(results).getByRole('link', { name: 'Achieng Sample' })).toBeInTheDocument();
    expect(next).toHaveFocus();

    await user.click(next);
    expect(await screen.findByRole('link', { name: 'Zawadi Sample' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('24 members found, page 2 of 2');
  });

  it('takes the corrected search while the first one still runs', async () => {
    searchMembers
      .mockReturnValueOnce(new Promise<SearchOutcome>(() => undefined))
      .mockResolvedValueOnce(found(['Amina Draftee']));
    const user = userEvent.setup();
    show();
    const name = screen.getByRole('textbox', { name: /Name/ });
    await user.type(name, 'draft{Enter}');
    await user.type(name, 'ee{Enter}');
    expect(await screen.findByRole('link', { name: 'Amina Draftee' })).toBeInTheDocument();
    expect(searchMembers).toHaveBeenCalledTimes(2);
  });

  it('shows a refusal at its field, or above the form, and keeps what was typed', async () => {
    searchMembers
      .mockResolvedValueOnce({ kind: 'refused', field: 'value', message: "This can't be it." })
      .mockResolvedValueOnce({ kind: 'refused', field: null, message: 'Wait a minute.' })
      .mockRejectedValueOnce(new Error('network'));
    const user = userEvent.setup();
    show();
    const name = screen.getByRole('textbox', { name: /Name/ });
    await user.type(name, 'sample{Enter}');
    await waitFor(() => {
      expect(name).toHaveAccessibleDescription(/This can't be it\./);
    });
    await searchAgain(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Wait a minute.');
    await searchAgain(user);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent("We couldn't reach the platform.");
    });
    expect(name).toHaveValue('sample');
  });

  it('tells a branch-scoped reader which members are searched', async () => {
    searchMembers.mockResolvedValueOnce(found([]));
    const user = userEvent.setup();
    show(true);
    expect(
      screen.getByText('Only members of branches you can view are shown.'),
    ).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'sample{Enter}');
    expect(await screen.findByText('No member found')).toBeInTheDocument();
  });
});
