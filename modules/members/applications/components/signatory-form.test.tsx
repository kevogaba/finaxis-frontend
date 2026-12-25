import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Save = (previous: unknown, formData: FormData) => Promise<unknown>;
const { saveSignatory, saveMandateRule, searchMembers } = vi.hoisted(() => ({
  saveSignatory: vi.fn<Save>(),
  saveMandateRule: vi.fn<Save>(),
  searchMembers: vi.fn(),
}));
vi.mock('../application-actions', () => ({ saveSignatory, saveMandateRule }));
vi.mock('../../find/search-actions', () => ({
  searchMembers: (...args: unknown[]) => searchMembers(...args) as unknown,
}));

const { SignatoryForm } = await import('./signatory-form');

const ACHIENG = '1e000000-0000-4000-8000-000000000001';
/** One page of twenty, of so many results. */
const pageOf = (totalItems: number, number = 0) => ({
  number,
  size: 20,
  totalItems,
  totalPages: Math.ceil(totalItems / 20),
  hasNext: (number + 1) * 20 < totalItems,
  hasPrevious: number > 0,
});
const row = (id: string, displayName: string, memberType = 'INDIVIDUAL') => ({
  member: { id, displayName, memberType, memberNumber: null, status: 'DRAFT' },
  branch: 'Head Office',
});
const props = {
  draft: { memberId: 'm-1', rowVersion: 4 },
  joint: false,
  adding: true,
  contextOrganisationId: 'org-1',
};
const defaults = { mandateRule: '', memberId: '', role: '', others: [] };
const finder = () => screen.getByRole('textbox', { name: /Find the person/ });

beforeEach(() => {
  vi.clearAllMocks();
  saveSignatory.mockResolvedValue({
    ok: false,
    formError: 'No.',
    fieldErrors: {},
    code: 'conflict',
    requestId: null,
  });
});

describe('SignatoryForm', () => {
  it('finds people, leaves out who can’t sign, and sends the one chosen', async () => {
    const user = userEvent.setup();
    searchMembers.mockResolvedValue({
      kind: 'found',
      rows: [row(ACHIENG, 'Achieng Sample'), row('g-1', 'Sample Group', 'GROUP')],
      page: pageOf(2),
    });
    renderWithProviders(<SignatoryForm {...props} defaults={defaults} />);

    await user.click(screen.getByRole('button', { name: 'Add signatory' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check the highlighted fields: Find the person, Role, Who has to sign.',
    );
    expect(finder()).toHaveAccessibleDescription('Find the person and choose them.');

    // Enter searches, and does not send the form.
    await user.type(finder(), 'sample{Enter}');
    await user.click(await screen.findByRole('radio', { name: /Achieng Sample/ }));
    expect(searchMembers).toHaveBeenCalledWith(
      'org-1',
      expect.objectContaining({ by: 'name', value: 'sample' }),
      0,
    );
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: /Role/ }), 'Chairperson');
    await user.click(screen.getByRole('combobox', { name: /Who has to sign/ }));
    await user.click(screen.getByRole('option', { name: 'Any two signatories' }));
    await user.click(screen.getByRole('button', { name: 'Add signatory' }));
    await waitFor(() => {
      expect(saveSignatory).toHaveBeenCalledOnce();
    });
    const sent = saveSignatory.mock.calls[0]?.[1].get('values') as string;
    expect(JSON.parse(sent)).toEqual({
      mandateRule: 'ANY_TWO',
      memberId: ACHIENG,
      role: 'Chairperson',
      others: [],
    });
  });

  it('looks a number up as a member number, and lets go of the person chosen before', async () => {
    const user = userEvent.setup();
    searchMembers.mockResolvedValueOnce({
      kind: 'found',
      rows: [row(ACHIENG, 'Achieng Sample')],
      page: pageOf(1),
    });
    renderWithProviders(
      <SignatoryForm {...props} defaults={{ ...defaults, mandateRule: 'ALL', role: 'Chair' }} />,
    );
    // The rule is chosen, so it isn't asked again.
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await user.type(finder(), 'GF-000001');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.click(await screen.findByRole('radio'));
    expect(searchMembers).toHaveBeenLastCalledWith(
      'org-1',
      expect.objectContaining({ by: 'number' }),
      0,
    );

    searchMembers.mockResolvedValueOnce({ kind: 'refused', message: 'Too many.', field: null });
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Too many.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add signatory' }));
    await waitFor(() => {
      expect(finder()).toHaveAccessibleDescription('Find the person and choose them.');
    });
    expect(saveSignatory).not.toHaveBeenCalled();
  });

  it('pages through the results of the search it ran, and says when a page has nobody', async () => {
    const user = userEvent.setup();
    const next = () => screen.getByRole('button', { name: /next page/i });
    searchMembers.mockResolvedValueOnce({
      kind: 'found',
      rows: [row('g-1', 'Sample Group', 'GROUP')],
      page: pageOf(45),
    });
    renderWithProviders(
      <SignatoryForm {...props} defaults={{ ...defaults, mandateRule: 'ALL' }} />,
    );
    await user.type(finder(), 'sample{Enter}');
    expect(
      await screen.findByText('Nobody on this page can sign. Look at the other pages.'),
    ).toBeInTheDocument();

    // What is typed next is not searched for until Search: the pages are of the search shown.
    await user.type(finder(), ' other');
    searchMembers.mockResolvedValueOnce({
      kind: 'found',
      rows: [row(ACHIENG, 'Achieng Sample')],
      page: pageOf(45, 1),
    });
    await user.click(next());
    await user.click(await screen.findByRole('radio', { name: /Achieng Sample/ }));
    expect(searchMembers).toHaveBeenLastCalledWith(
      'org-1',
      expect.objectContaining({ value: 'sample' }),
      1,
    );

    // A page that fails leaves the one shown, and the person chosen on it.
    searchMembers.mockResolvedValueOnce({ kind: 'refused', message: 'Too many.', field: null });
    await user.click(next());
    expect(await screen.findByText('Too many.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Achieng Sample/ })).toBeChecked();

    searchMembers.mockResolvedValueOnce({
      kind: 'found',
      rows: [row('m-9', 'Juma Sample')],
      page: pageOf(45, 2),
    });
    await user.click(next());
    expect(await screen.findByRole('radio', { name: /Juma Sample/ })).not.toBeChecked();
    // Nobody out of sight stays chosen.
    await user.type(screen.getByRole('textbox', { name: /Role/ }), 'Chair');
    await user.click(screen.getByRole('button', { name: 'Add signatory' }));
    await waitFor(() => {
      expect(finder()).toHaveAccessibleDescription('Find the person and choose them.');
    });
    expect(saveSignatory).not.toHaveBeenCalled();
  });

  it('changes a recorded role alone', () => {
    renderWithProviders(
      <SignatoryForm
        {...props}
        adding={false}
        defaults={{ ...defaults, mandateRule: 'ALL', memberId: ACHIENG, role: 'Chair' }}
      />,
    );
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: /Role/ })).toHaveValue('Chair');
  });
});
