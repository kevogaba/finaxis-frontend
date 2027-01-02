import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import type { BylawParameters } from '../bylaw-contract';
import { BylawProposeForm } from './bylaw-propose-form';

const ORG = '11111111-1111-4111-8111-111111111111';
const REFUSED: ActionResult = {
  ok: false,
  formError: 'A proposal is already pending.',
  fieldErrors: {},
  code: 'member.bylaw_pending_exists',
  requestId: 'r-1',
};
const APPROVED: BylawParameters = {
  entranceFee: { amount: '500', currency: 'KES' },
  exitNoticeDays: 60,
  dormancyMonths: 12,
  allowedMemberTypes: ['INDIVIDUAL'],
  minimumShareCapital: { amount: '20000', currency: 'KES' },
  shareBuildupMonths: 12,
  dividendBasis: 'WEIGHTED_AVERAGE',
  dividendEligibility: null,
  dividendDeductsShareArrears: false,
  dividendDefaultPayoutRoute: null,
  paymentAllocationPriority: ['LOAN', 'FEE', 'SHARES', 'DEPOSIT'],
  excessMoneyRoute: null,
  chequeBounceFee: { amount: '750', currency: 'KES' },
  minimumMonthlyDeposit: { amount: '2000', currency: 'KES' },
  depositInterestBasis: null,
  depositInterestSource: null,
  depositInterestRoute: null,
  withdrawalNoticeAbove: null,
  withdrawalNoticeDays: null,
  loanDepositMultiple: '3',
  loanMinimumNetPayPercent: null,
  loanMinimumMembershipMonths: null,
  loanMinimumShareCapital: null,
};

function renderForm(current: BylawParameters | null, result: ActionResult = REFUSED) {
  const action = vi.fn((_previous: ActionResult | null, _formData: FormData) =>
    Promise.resolve(result),
  );
  renderWithProviders(
    <BylawProposeForm
      currencyCode="KES"
      current={current}
      startsAfter={current ? '1 Jan 2026' : null}
      contextOrganisationId={ORG}
      action={action}
    />,
  );
  return action;
}

const setStart = () =>
  fireEvent.change(screen.getByLabelText(/In force from/), { target: { value: '2027-01-01' } });
const next = () => screen.getByRole('button', { name: 'Continue' });
const submit = () => screen.findByRole('button', { name: 'Propose by-laws' });

/** From the first step to the review. */
async function toReview(user: ReturnType<typeof userEvent.setup>) {
  await user.click(next());
  await screen.findByRole('heading', { name: 'Shares and dividends' });
  await user.click(next());
  await screen.findByRole('heading', { name: 'Payments' });
  await user.click(next());
  await screen.findByRole('heading', { name: 'Deposits and savings' });
  await user.click(next());
  await screen.findByRole('heading', { name: 'Loans' });
  await user.click(next());
  await submit();
}

describe('BylawProposeForm', () => {
  it('starts from the approved values and sends what was changed with the rest', async () => {
    const action = renderForm(APPROVED);
    const user = userEvent.setup();
    expect(screen.getByLabelText(/Entrance fee/)).toHaveValue('500');
    expect(screen.getByRole('checkbox', { name: 'Individual' })).toBeChecked();
    expect(screen.getByText(/after 1 Jan 2026/)).toBeInTheDocument();

    setStart();
    await user.clear(screen.getByLabelText(/Exit notice/));
    await user.type(screen.getByLabelText(/Exit notice/), '90');
    await user.click(screen.getByRole('checkbox', { name: 'Group' }));
    await toReview(user);
    expect(action).not.toHaveBeenCalled();
    await user.click(await submit());

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });
    const data = action.mock.calls[0]?.[1];
    expect(Object.fromEntries(data ?? new FormData())).toMatchObject({
      currencyCode: 'KES',
      effectiveFrom: '2027-01-01',
      entranceFee: '500',
      exitNoticeDays: '90',
      dormancyMonths: '12',
      allowedMemberTypes: 'INDIVIDUAL,GROUP',
      minimumShareCapital: '20000',
      shareBuildupMonths: '12',
      dividendBasis: 'WEIGHTED_AVERAGE',
      dividendEligibility: '',
      dividendDeductsShareArrears: 'false',
      dividendDefaultPayoutRoute: '',
      paysFirst: 'LOAN',
      paysSecond: 'FEE',
      paysThird: 'SHARES',
      paysFourth: 'DEPOSIT',
      excessMoneyRoute: '',
      chequeBounceFee: '750',
      minimumMonthlyDeposit: '2000',
      loanDepositMultiple: '3',
      contextOrganisationId: ORG,
    });
  });

  it('names every missing field of a first version, and sends nothing', async () => {
    const action = renderForm(null);
    await userEvent.setup().click(next());

    expect(
      await screen.findByText(
        'Check the highlighted fields: In force from, Entrance fee, Exit notice, Dormant after, Member types.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Choose at least one member type.')).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it('shows a refusal with its reference, keeps the values and replays the same key', async () => {
    const action = renderForm(APPROVED);
    const user = userEvent.setup();
    setStart();
    await toReview(user);
    await user.click(await submit());
    expect(
      await screen.findByText('A proposal is already pending. Reference: r-1'),
    ).toBeInTheDocument();
    expect(screen.getByText('20,000.00', { exact: false })).toBeInTheDocument();

    await user.click(await submit());
    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(2);
    });
    const keys = action.mock.calls.map((call) => call[1].get('idempotencyKey'));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it('stops at an order that names one twice, and clears it once put right', async () => {
    renderForm(APPROVED);
    const user = userEvent.setup();
    setStart();
    await user.click(next());
    await screen.findByRole('heading', { name: 'Shares and dividends' });
    await user.click(next());
    const choose = async (place: string, option: string) => {
      await user.click(await screen.findByRole('combobox', { name: place }));
      await user.click(await screen.findByRole('option', { name: option }));
    };
    await choose('A payment pays second', 'Loans');
    await user.click(next());
    expect(await screen.findByText(/This is chosen already/)).toBeInTheDocument();
    await choose('A payment pays first', 'Fees');
    await waitFor(() => {
      expect(screen.queryByText(/This is chosen already/)).not.toBeInTheDocument();
    });
    await user.click(next());
    await screen.findByRole('heading', { name: 'Deposits and savings' });
    await user.click(next());
    await screen.findByRole('heading', { name: 'Loans' });
    await user.click(next());
    await submit();
    expect(screen.getByText('Fees, Loans, Shares, Savings and deposits')).toBeInTheDocument();
  });

  it('stops at half of the notice rule and at a loan rule out of bounds, and clears each', async () => {
    renderForm(APPROVED);
    const user = userEvent.setup();
    setStart();
    for (const heading of ['Shares and dividends', 'Payments', 'Deposits and savings']) {
      await user.click(next());
      await screen.findByRole('heading', { name: heading });
    }
    await user.type(screen.getByLabelText(/Notice of a withdrawal above/), '200000');
    await user.click(next());
    expect(await screen.findByText(/Enter how many days of notice/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/Notice of a withdrawal above/));
    await waitFor(() => {
      expect(screen.queryByText(/Enter how many days of notice/)).not.toBeInTheDocument();
    });
    await user.click(next());
    await screen.findByRole('heading', { name: 'Loans' });
    await user.clear(screen.getByLabelText(/Take-home pay that must be left/));
    await user.type(screen.getByLabelText(/Take-home pay that must be left/), '133');
    await user.click(next());
    expect(await screen.findByText(/a percentage above 0 and up to 100/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/Take-home pay that must be left/));
    await user.type(screen.getByLabelText(/Take-home pay that must be left/), '33.33');
    await user.click(next());
    await submit();
    expect(screen.getByText('33.33%')).toBeInTheDocument();
  });

  it('reopens the step of a field the platform refuses', async () => {
    renderForm(APPROVED, {
      ok: false,
      formError: 'Some values need attention.',
      fieldErrors: { shareBuildupMonths: 'Too long.' },
      code: 'validation_failed',
      requestId: null,
    });
    const user = userEvent.setup();
    setStart();
    await toReview(user);
    await user.click(await submit());
    expect(await screen.findByText('Too long.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Time to pay it in full/)).toHaveFocus();
  });
});
