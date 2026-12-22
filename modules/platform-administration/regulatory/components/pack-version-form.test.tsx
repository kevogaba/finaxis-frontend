import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { renderWithProviders } from '@/test/test-utils';
import { blankRow, rowFromParameter, type ParameterRow } from '../pack-form-rules';
import { PackVersionForm, type PackVersionFormProps } from './pack-version-form';

const PACK = '18000000-0000-4000-8000-000000000004';
const VERSION = '18100000-0000-4000-8000-000000000401';
const ORG = '11111111-1111-4111-8111-111111111111';

const SAVED: ActionResult = { ok: true };

/** An action that records each submit; it never redirects, so the form stays on screen. */
function recordingAction(result: ActionResult = SAVED) {
  return vi.fn((_previous: ActionResult | null, _formData: FormData) => Promise.resolve(result));
}

function renderForm(overrides: Partial<PackVersionFormProps> = {}, action = recordingAction()) {
  renderWithProviders(
    <PackVersionForm
      mode="propose"
      packId={PACK}
      effectiveFrom=""
      changeSummary=""
      rows={[blankRow()]}
      cancelHref={`/platform-admin/regulatory-packs/${PACK}`}
      contextOrganisationId={ORG}
      action={action}
      {...overrides}
    />,
  );
  return action;
}

const PERCENT_ROW: ParameterRow = {
  key: 'min_ratio',
  valueType: 'PERCENT',
  enumList: false,
  valueText: '15',
  currency: '',
  sourceCitation: 'GN 675 of 2019, reg 46(1)',
  read: null,
};

async function fillProposal(user: ReturnType<typeof userEvent.setup>) {
  fireEvent.change(screen.getByLabelText(/Takes effect on/), { target: { value: '2027-01-01' } });
  await user.type(screen.getByLabelText(/Change summary/), 'Liquidity ratio update');
  await user.type(screen.getByLabelText(/Key, parameter 1/), 'min_ratio');
  await user.click(screen.getByRole('combobox', { name: /Value type, parameter 1/ }));
  await user.click(screen.getByRole('option', { name: 'Percentage' }));
  await user.type(screen.getByLabelText(/Value, parameter 1/), '15');
  await user.type(
    screen.getByLabelText(/Source citation, parameter 1/),
    'GN 675 of 2019, reg 46(1)',
  );
}

describe('PackVersionForm', () => {
  it('labels every row field by its number and keeps the last row from being removed', () => {
    renderForm();

    expect(screen.getByLabelText(/Key, parameter 1/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Value type, parameter 1/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Value, parameter 1/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Source citation, parameter 1/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove parameter 1' })).toBeDisabled();
  });

  it('adds and removes parameter rows', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('button', { name: 'Add parameter' }));
    expect(screen.getByLabelText(/Key, parameter 2/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove parameter 2' }));
    await waitFor(() => {
      expect(screen.queryByLabelText(/Key, parameter 2/)).not.toBeInTheDocument();
    });
  });

  it('refuses a submit with a missing key and a value that does not fit its type, and sends nothing', async () => {
    const user = userEvent.setup();
    const action = renderForm();

    await user.click(screen.getByRole('button', { name: 'Propose version' }));

    expect(
      await screen.findByText('Check the highlighted fields before saving.'),
    ).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it('sends a complete proposal as one parameters field with the minted key', async () => {
    const user = userEvent.setup();
    const action = renderForm();

    await fillProposal(user);
    await user.click(screen.getByRole('button', { name: 'Propose version' }));

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });
    const formData = action.mock.calls[0]?.[1];
    expect(formData?.get('effectiveFrom')).toBe('2027-01-01');
    expect(formData?.get('changeSummary')).toBe('Liquidity ratio update');
    expect(formData?.get('packId')).toBe(PACK);
    expect(formData?.get('contextOrganisationId')).toBe(ORG);
    expect(formData?.get('idempotencyKey')).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(formData?.get('parameters') as string)).toEqual([
      {
        parameter_key: 'min_ratio',
        value_type: 'PERCENT',
        value: '15',
        source_citation: 'GN 675 of 2019, reg 46(1)',
      },
    ]);
  });

  it('returns a named start-date refusal to its field and keeps the request reference on the alert', async () => {
    const user = userEvent.setup();
    const action = recordingAction({
      ok: false,
      formError: 'The start must fall after today.',
      fieldErrors: { effectiveFrom: 'The start must fall after today.' },
      code: 'regulatory.pack_version_effective_from_not_future',
      requestId: 'req-42',
    });
    renderForm({}, action);

    await fillProposal(user);
    await user.click(screen.getByRole('button', { name: 'Propose version' }));

    const reference = await screen.findByText(/Reference: req-42/);
    const alert = reference.closest('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('The start must fall after today.');
    expect(screen.getByLabelText(/Takes effect on/)).toHaveAccessibleDescription(
      'The start must fall after today.',
    );
  });

  it('opens an amendment on the draft rows, without the start date and summary fields', () => {
    const rows = [PERCENT_ROW];
    renderForm({
      mode: 'amend',
      versionId: VERSION,
      effectiveFrom: '2027-01-01',
      changeSummary: 'Liquidity ratio update',
      rows,
      factsNote: 'Takes effect on Friday, 1 January 2027. Summary: Liquidity ratio update',
    });

    expect(screen.queryByLabelText(/Takes effect on/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Change summary/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Value, parameter 1/)).toHaveValue('15');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
  });

  it('takes a currency input for a money row and names it by its number', () => {
    renderForm({
      rows: [
        {
          ...PERCENT_ROW,
          key: 'min_capital',
          valueType: 'MONEY',
          valueText: '2000000',
          currency: 'TZS',
        },
      ],
    });

    expect(screen.getByLabelText(/Currency, parameter 1/)).toHaveValue('TZS');
  });

  it('offers yes or no for a BOOLEAN row and clears the value when the type changes to it', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText(/Value, parameter 1/), '15');
    await user.click(screen.getByRole('combobox', { name: /Value type, parameter 1/ }));
    await user.click(screen.getByRole('option', { name: 'Yes or no' }));

    expect(screen.getByRole('combobox', { name: /Value, parameter 1/ })).not.toHaveTextContent(
      /Yes|No/,
    );
    await user.click(screen.getByRole('combobox', { name: /Value, parameter 1/ }));
    await user.click(screen.getByRole('option', { name: 'Yes' }));
    expect(screen.getByRole('combobox', { name: /Value, parameter 1/ })).toHaveTextContent('Yes');
  });

  it('clears a yes or no answer when the type changes away from BOOLEAN', async () => {
    const user = userEvent.setup();
    renderForm({
      rows: [
        {
          ...PERCENT_ROW,
          key: 'authority_limits_required',
          valueType: 'BOOLEAN',
          valueText: 'true',
        },
      ],
    });

    await user.click(screen.getByRole('combobox', { name: /Value type, parameter 1/ }));
    await user.click(screen.getByRole('option', { name: 'Percentage' }));

    expect(screen.getByLabelText(/Value, parameter 1/)).toHaveValue('');
  });

  it('sends a several-of-a-set ENUM as an array, with one member and with none', async () => {
    const user = userEvent.setup();
    const action = renderForm();

    fireEvent.change(screen.getByLabelText(/Takes effect on/), { target: { value: '2027-01-01' } });
    await user.type(screen.getByLabelText(/Change summary/), 'Weekend days');
    await user.type(screen.getByLabelText(/Key, parameter 1/), 'weekend_days');
    await user.click(screen.getByRole('combobox', { name: /Value type, parameter 1/ }));
    await user.click(screen.getByRole('option', { name: 'Several of a set' }));
    await user.type(screen.getByLabelText(/Value, parameter 1/), 'SUNDAY');
    await user.type(screen.getByLabelText(/Source citation, parameter 1/), 'ADR 0060 Q16');
    await user.click(screen.getByRole('button', { name: 'Propose version' }));

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });
    const sent = JSON.parse(action.mock.calls[0]?.[1].get('parameters') as string) as {
      value: unknown;
    }[];
    expect(sent[0]?.value).toEqual(['SUNDAY']);
  });

  it('sends an empty several-of-a-set ENUM as an empty array', async () => {
    const user = userEvent.setup();
    const action = renderForm({
      rows: [
        {
          key: 'weekend_days',
          valueType: 'ENUM',
          enumList: true,
          valueText: '',
          currency: '',
          sourceCitation: 'ADR 0060 Q16',
          read: null,
        },
      ],
    });

    fireEvent.change(screen.getByLabelText(/Takes effect on/), { target: { value: '2027-01-01' } });
    await user.type(screen.getByLabelText(/Change summary/), 'Weekend days');
    await user.click(screen.getByRole('button', { name: 'Propose version' }));

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });
    const sent = JSON.parse(action.mock.calls[0]?.[1].get('parameters') as string) as {
      value: unknown;
    }[];
    expect(sent[0]?.value).toEqual([]);
  });

  it('shows a row of an unknown stored type read-only and sends its value as stored', async () => {
    const user = userEvent.setup();
    const action = renderForm({
      rows: [
        rowFromParameter({
          key: 'future_parameter',
          valueType: 'RATIO_V2',
          value: { numerator: 3 },
          sourceCitation: 'GN 1 of 2030',
        }),
      ],
    });

    expect(screen.getByLabelText(/Value type, parameter 1/)).toBeDisabled();
    expect(screen.getByLabelText(/Value type, parameter 1/)).toHaveValue('RATIO_V2');
    expect(screen.getByLabelText(/Value, parameter 1/)).toHaveAttribute('readonly');

    fireEvent.change(screen.getByLabelText(/Takes effect on/), { target: { value: '2027-01-01' } });
    await user.type(screen.getByLabelText(/Change summary/), 'Future parameter');
    await user.click(screen.getByRole('button', { name: 'Propose version' }));

    await waitFor(() => {
      expect(action).toHaveBeenCalledTimes(1);
    });
    expect(JSON.parse(action.mock.calls[0]?.[1].get('parameters') as string)).toEqual([
      {
        parameter_key: 'future_parameter',
        value_type: 'RATIO_V2',
        value: { numerator: 3 },
        source_citation: 'GN 1 of 2030',
      },
    ]);
  });

  it('wires a currency error to the currency field, not the value', async () => {
    const user = userEvent.setup();
    renderForm();

    fireEvent.change(screen.getByLabelText(/Takes effect on/), { target: { value: '2027-01-01' } });
    await user.type(screen.getByLabelText(/Change summary/), 'Capital');
    await user.type(screen.getByLabelText(/Key, parameter 1/), 'min_capital');
    await user.click(screen.getByRole('combobox', { name: /Value type, parameter 1/ }));
    await user.click(screen.getByRole('option', { name: 'Amount of money' }));
    await user.type(screen.getByLabelText(/Value, parameter 1/), '5000');
    await user.type(screen.getByLabelText(/Currency, parameter 1/), 'ke');
    await user.type(screen.getByLabelText(/Source citation, parameter 1/), 'GN 675');
    await user.click(screen.getByRole('button', { name: 'Propose version' }));

    const currency = await screen.findByLabelText(/Currency, parameter 1/);
    expect(currency).toHaveAccessibleDescription(/three-letter currency code/);
    expect(screen.getByLabelText(/Value, parameter 1/)).not.toHaveAccessibleDescription(
      /currency code/,
    );
  });

  it('moves focus to the row that takes a removed row place, or to Add parameter', async () => {
    const user = userEvent.setup();
    renderForm({ rows: [PERCENT_ROW, { ...PERCENT_ROW, key: 'second_ratio' }] });

    await user.click(screen.getByRole('button', { name: 'Remove parameter 1' }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Key, parameter 1/)).toHaveFocus();
    });
    expect(screen.getByLabelText(/Key, parameter 1/)).toHaveValue('second_ratio');

    await user.click(screen.getByRole('button', { name: 'Add parameter' }));
    await user.click(screen.getByRole('button', { name: 'Remove parameter 2' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add parameter' })).toHaveFocus();
    });
  });

  it('stops adding at 100 rows and says why', () => {
    const rows = Array.from({ length: 100 }, (_, index) => ({
      ...PERCENT_ROW,
      key: `ratio_${index}`,
    }));
    renderForm({ rows });

    expect(screen.getByRole('button', { name: 'Add parameter' })).toBeDisabled();
    expect(screen.getByText('A version holds at most 100 parameters.')).toBeInTheDocument();
  });
});
