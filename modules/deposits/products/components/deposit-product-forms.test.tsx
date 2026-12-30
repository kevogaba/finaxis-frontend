import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { rulesFixture } from '../deposit-product-fixtures';
import { rulesDefaults } from '../deposit-product-schemas';

type Save = (previous: unknown, formData: FormData) => Promise<unknown>;
const { create, propose } = vi.hoisted(() => ({ create: vi.fn<Save>(), propose: vi.fn<Save>() }));
vi.mock('../deposit-product-actions', () => ({
  createDepositProduct: create,
  proposeProductRules: propose,
}));

const { DepositProductForm } = await import('./deposit-product-form');
const { ProductRulesForm } = await import('./product-rules-form');

const SET = '60000000-0000-4000-8000-000000000021';
const REFUSED = {
  ok: false,
  formError: 'No.',
  fieldErrors: {},
  code: 'deposits.terms_invalid',
  requestId: null,
};
const valuesOf = (save: typeof create): unknown =>
  JSON.parse((save.mock.calls[0]?.[1].get('values') ?? '{}') as string);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('DepositProductForm', () => {
  it('asks for a kind of savings only for savings', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(
      <DepositProductForm family="savings" contextOrganisationId="org" />,
    );
    await user.click(screen.getByRole('button', { name: 'Create product' }));
    expect(
      await screen.findByText('Check the highlighted fields: Name, Code, Kind of savings.'),
    ).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    unmount();
    renderWithProviders(<DepositProductForm family="bosa" contextOrganisationId="org" />);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

describe('ProductRulesForm', () => {
  const approved = rulesFixture({ mappingSetId: SET });
  const show = (type: 'ORDINARY' | 'MEMBER_DEPOSIT', more = false) =>
    renderWithProviders(
      <ProductRulesForm
        family={type === 'ORDINARY' ? 'savings' : 'bosa'}
        product={{ id: 'p-1', type, currencyCode: 'KES' }}
        defaults={rulesDefaults(approved, [SET])}
        mappingSets={[{ value: SET, label: 'Deposits (DEP)' }]}
        moreMappingSets={more}
        contextOrganisationId="org"
      />,
    );

  it('keeps the approved rules, asks only for a start, and shows all of it before sending', async () => {
    propose.mockResolvedValue(REFUSED);
    const user = userEvent.setup();
    show('ORDINARY');
    const next = () => user.click(screen.getByRole('button', { name: 'Continue' }));
    await next();
    expect(await screen.findByText('Choose the start date.')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Start date/), '2027-01-01');
    await next();
    await user.click(await screen.findByRole('button', { name: 'Remove step 2' }));
    expect(
      screen.queryByRole('combobox', { name: /A higher rate applies to/ }),
    ).not.toBeInTheDocument();
    await next();
    await screen.findByLabelText(/Must stay in the account/);
    await next();
    expect(await screen.findByText('Interest a year')).toBeInTheDocument();
    expect(screen.getByText('Deposits (DEP)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findByText('No.')).toBeInTheDocument();
    expect(valuesOf(propose)).toMatchObject({
      effectiveFrom: '2027-01-01',
      tiers: [{ from: '0', rate: '2' }],
      withdrawalCharge: '30',
    });
    expect(propose.mock.calls[0]?.[1].get('productType')).toBe('ORDINARY');
  });

  it('asks member deposits for four things on one page', async () => {
    propose.mockResolvedValue(REFUSED);
    const user = userEvent.setup();
    show('MEMBER_DEPOSIT', true);
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
    expect(screen.getByText(/Only the first 100 approved sets/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Start date/), '2027-01-01');
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findByText('No.')).toBeInTheDocument();
    expect(propose.mock.calls[0]?.[1].get('family')).toBe('bosa');
  });
});
