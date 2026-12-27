import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Save = (previous: unknown, formData: FormData) => Promise<unknown>;
const { create, propose } = vi.hoisted(() => ({ create: vi.fn<Save>(), propose: vi.fn<Save>() }));
vi.mock('../share-product-actions', () => ({
  createShareProduct: create,
  proposeShareTerms: propose,
}));

const { ShareProductForm } = await import('./share-product-form');
const { ShareTermsForm } = await import('./share-terms-form');

const SET = '5a000000-0000-4000-8000-000000000021';
const valuesOf = (save: typeof create): unknown =>
  JSON.parse((save.mock.calls[0]?.[1].get('values') ?? '{}') as string);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ShareProductForm', () => {
  it('names the fields left empty and sends nothing', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ShareProductForm contextOrganisationId="org" />);
    await user.click(screen.getByRole('button', { name: 'Create product' }));
    expect(
      await screen.findByText('Check the highlighted fields: Name, Code, Type.'),
    ).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });
});

describe('ShareTermsForm', () => {
  const defaults = {
    effectiveFrom: '',
    parValue: '100',
    minimumPaid: '20000',
    transferable: 'true',
    seizableOnDefault: 'false',
    mappingSetId: SET,
    regulatorApprovalReference: '',
  };
  const show = (more = false) =>
    renderWithProviders(
      <ShareTermsForm
        product={{ id: 'p-1', shareClass: 'COMPULSORY', currencyCode: 'KES' }}
        defaults={defaults}
        mappingSets={[{ value: SET, label: 'Member shares (SHARES)' }]}
        moreMappingSets={more}
        contextOrganisationId="org"
      />,
    );

  it('keeps the approved terms, asks only for a start date, and sends the whole', async () => {
    propose.mockResolvedValue({
      ok: false,
      formError: 'No.',
      fieldErrors: { minimumPaid: 'Enter at least the minimum share capital in your by-laws.' },
      code: 'shares.minimum_below_bylaws',
      requestId: null,
    });
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(
      await screen.findByText('Check the highlighted fields: Start date.'),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Start date/), '2027-01-01');
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    await waitFor(() => {
      expect(
        screen.getByRole('textbox', { name: 'Least a member holds (KES)' }),
      ).toHaveAccessibleDescription('Enter at least the minimum share capital in your by-laws.');
    });
    expect(valuesOf(propose)).toEqual({ ...defaults, effectiveFrom: '2027-01-01' });
    expect(propose.mock.calls[0]?.[1].get('productId')).toBe('p-1');
  });

  it('says so when there are more mapping sets than it lists', () => {
    show(true);
    expect(screen.getByText(/Only the first 100 approved sets/)).toBeInTheDocument();
  });
});
