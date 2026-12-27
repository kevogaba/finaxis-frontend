import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import type { LegAccount } from '../leg-accounts';
import { blankLeg } from '../version-form-schema';

const { actions } = vi.hoisted(() => ({
  actions: {
    createPostingRuleAction: vi.fn(),
    createRuleVersionAction: vi.fn(),
    amendRuleVersionAction: vi.fn(),
    submitRuleVersionAction: vi.fn(),
    approveRuleVersionAction: vi.fn(),
    rejectOrCancelRuleVersionAction: vi.fn(),
    retireRuleVersionAction: vi.fn(),
  },
}));
vi.mock('../posting-rule-actions', () => actions);
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const { VersionForm } = await import('./version-form');
const { SubmitVersionForm } = await import('./submit-version-form');
const { VersionActions } = await import('./version-actions');

const RULE = '0c000000-0000-4000-8000-000000000001';
const CASH = '0c000000-0000-4000-8000-0000000000aa';
const FX = '0c000000-0000-4000-8000-0000000000bb';
const refused = (formError: string) => ({
  ok: false,
  formError,
  fieldErrors: {},
  code: null,
  requestId: null,
});
const account = (id: string, code: string, more: Partial<LegAccount> = {}): LegAccount => ({
  id,
  code,
  name: 'Till',
  currencyCode: 'KES',
  isMonetary: true,
  isControlAccount: false,
  designation: null,
  usable: true,
  ...more,
});
const ACCOUNTS = [account(CASH, '1000'), account(FX, '4000', { designation: 'FX_ROUNDING' })];
const sent = (mock: ReturnType<typeof vi.fn>, call = 0) =>
  (mock.mock.calls[call] as unknown[]).at(-1) as FormData;
const field = (name: string | RegExp) => screen.getByRole('textbox', { name });

beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) action.mockResolvedValue(refused('Refused.'));
});

describe('VersionForm', () => {
  const legs = [
    { ...blankLeg('DEBIT'), accountId: CASH, amountSource: 'PAID' },
    { ...blankLeg('CREDIT'), accountId: CASH, amountSource: 'PAID', percentage: '40' },
  ];
  const show = (more: object = {}) =>
    renderWithProviders(
      <VersionForm
        ruleId={RULE}
        initial={{ effectiveFrom: '2026-10-01', description: '', legs }}
        accounts={ACCOUNTS}
        truncated={false}
        cancelHref="/x"
        {...more}
      />,
    );

  it('warns about legs that cannot balance, but saves the draft with one key on a retry', async () => {
    const user = userEvent.setup();
    show();
    expect(screen.getByText(/can never be equal/)).toBeVisible();
    const save = screen.getByText('Create draft');
    await user.click(save);
    await waitFor(() => {
      expect(actions.createRuleVersionAction).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Refused.')).toBeVisible();
    await user.click(save);
    await waitFor(() => {
      expect(actions.createRuleVersionAction).toHaveBeenCalledTimes(2);
    });
    const first = sent(actions.createRuleVersionAction);
    expect(JSON.parse(first.get('legs') as string)).toHaveLength(2);
    expect(first.get('idempotencyKey')).toBe(
      sent(actions.createRuleVersionAction, 1).get('idempotencyKey'),
    );
  });

  it('shows a rounding leg with its account only, and points at what is missing', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Add leg' }));
    const third = screen.getByRole('group', { name: 'Leg 3' });
    await user.click(within(third).getByRole('combobox', { name: 'What it posts' }));
    await user.click(screen.getByRole('option', { name: /rounding difference/ }));
    expect(within(third).queryByRole('textbox', { name: /Amount code/ })).toBeNull();
    expect(within(third).queryByRole('checkbox')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await within(third).findByText('Choose an account.')).toBeVisible();
    expect(actions.createRuleVersionAction).not.toHaveBeenCalled();
    await user.click(within(third).getByRole('combobox', { name: 'Account' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      '4000 · Till (KES)',
    ]);
  });

  it('says why there are no accounts to choose from', () => {
    show({ accounts: [], chartHidden: true });
    expect(screen.getByText(/can't view the chart of accounts/)).toBeVisible();
  });

  it('shows an account it could not read, and keeps it on a save', async () => {
    const user = userEvent.setup();
    show({ accounts: [] });
    const [picker] = screen.getAllByRole('combobox', { name: 'Account' });
    expect(picker).toHaveValue(`Account ${CASH.slice(0, 8)}`);
    expect(picker).toHaveAccessibleDescription(/couldn't read this account/);
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => {
      expect(actions.createRuleVersionAction).toHaveBeenCalledOnce();
    });
    expect(sent(actions.createRuleVersionAction).get('legs')).toContain(CASH);
  });

  it('stops on a kept account the leg can no longer use, and saves an edit with its version', async () => {
    const user = userEvent.setup();
    const { unmount } = show({ accounts: [account(CASH, '1000', { usable: false })] });
    expect(screen.getAllByText(/can't post to this account/)).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText(/A leg names an account/)).toBeVisible();
    expect(actions.createRuleVersionAction).not.toHaveBeenCalled();
    unmount();
    show({ draft: { id: CASH, rowVersion: 7 } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(sent(actions.amendRuleVersionAction).get('rowVersion')).toBe('7');
    });
  });
});

describe('SubmitVersionForm', () => {
  it('asks for a rate only for a foreign currency, and shows its value', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SubmitVersionForm
        version={{ id: CASH, ruleId: RULE, rowVersion: 2 }}
        prompts={[{ code: 'SOLD', currencyCode: 'KES', needsReference: true }]}
        functionalCurrency="KES"
        usesRoles
        mappingSets={{ sets: [{ id: FX, code: 'KE', name: 'Kenya' }], truncated: false }}
        cancelHref="/x"
      />,
    );
    expect(screen.queryByRole('textbox', { name: /Exchange rate/ })).toBeNull();
    await user.clear(field(/Currency/));
    await user.type(field(/Currency/), 'usd');
    await user.type(field(/^Amount/), '10');
    await user.type(field(/Position reference/), 'LN-1');
    await user.click(screen.getByRole('button', { name: 'Submit for approval' }));
    expect(await screen.findByText('Enter how many KES one USD is worth.')).toBeVisible();
    await user.type(field(/Exchange rate/), '129.5');
    expect(await screen.findByText(/Worth .*1,295\.00/)).toBeVisible();
    await user.click(screen.getByRole('combobox', { name: 'Mapping set' }));
    await user.click(screen.getByRole('option', { name: 'KE · Kenya' }));
    await user.click(screen.getByRole('button', { name: 'Submit for approval' }));
    expect(await screen.findByText('Refused.')).toBeVisible();
    const data = sent(actions.submitRuleVersionAction);
    expect(data.get('mappingSetId')).toBe(FX);
    expect(JSON.parse(data.get('facts') as string)).toEqual([
      { code: 'SOLD', amount: '10', currencyCode: 'USD', rate: '129.5', positionReference: 'LN-1' },
    ]);
  });
});

describe('VersionActions', () => {
  const show = (names: readonly ('approve' | 'retire' | 'edit' | 'cancel')[]) =>
    renderWithProviders(
      <VersionActions
        version={{ id: CASH, ruleId: RULE, number: 3, rowVersion: 2 }}
        actions={names}
        approvalEffect="It takes over from version 2."
        approvalWarnings={['Check the date.']}
        previewHref="/preview"
        earliestLastDay="2026-09-07"
      />,
    );

  it('shows what an approval does and what to weigh, and sends the version shown', async () => {
    const user = userEvent.setup();
    show(['approve']);
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('It takes over from version 2.')).toBeVisible();
    expect(within(dialog).getByText('Check the date.')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await within(dialog).findByText('Refused.')).toBeVisible();
    expect(sent(actions.approveRuleVersionAction).get('rowVersion')).toBe('2');
  });

  it('retires with a last day that starts at the earliest one', async () => {
    const user = userEvent.setup();
    show(['retire']);
    await user.click(screen.getByRole('button', { name: 'More actions for Version 3' }));
    await user.click(screen.getByRole('menuitem', { name: 'Retire' }));
    const dialog = await screen.findByRole('alertdialog').catch(() => screen.getByRole('dialog'));
    expect(within(dialog).getByLabelText(/Last day in force/)).toHaveValue('2026-09-07');
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Not used');
    await user.click(within(dialog).getByRole('button', { name: 'Retire' }));
    expect(await within(dialog).findByText('Refused.')).toBeVisible();
    expect(sent(actions.retireRuleVersionAction).get('effectiveTo')).toBe('2026-09-07');
  });
});
