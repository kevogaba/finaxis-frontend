import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionResult } from '@/lib/api/action-result';
import { identityDefaults } from '../identity-schema';
import { PHONE_INVALID } from '@/lib/phone';
import { renderWithProviders } from '@/test/test-utils';

type Action = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;
const {
  startApplication,
  saveNameAndMembership,
  savePersonalDetails,
  saveAddresses,
  saveIdentity,
} = vi.hoisted(() => ({
  startApplication: vi.fn<Action>(),
  saveNameAndMembership: vi.fn<Action>(),
  savePersonalDetails: vi.fn<Action>(),
  saveAddresses: vi.fn<Action>(),
  saveIdentity: vi.fn<Action>(),
}));
vi.mock('../application-actions', () => ({
  startApplication,
  saveNameAndMembership,
  savePersonalDetails,
  saveAddresses,
  saveIdentity,
}));

const { StartApplicationForm } = await import('./start-application-form');
const { NameAndMembershipForm, PersonalDetailsForm } = await import('./personal-details-form');
const { IdentityForm } = await import('./identity-form');
const { AddressesForm } = await import('./addresses-form');

const HEAD_OFFICE = '08000000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000001';
const branches = [
  { value: HEAD_OFFICE, label: 'Head Office' },
  { value: '08000000-0000-4000-8000-000000000002', label: 'Westlands' },
];
const individuals = [{ value: 'INDIVIDUAL', label: 'Individual' }];
const languages = [
  { value: 'en', label: 'English' },
  { value: 'sw', label: 'Swahili' },
];
const countries = [
  { value: 'KE', label: 'Kenya' },
  { value: 'TZ', label: 'Tanzania' },
];
const failure = (over: Partial<Extract<ActionResult, { ok: false }>> = {}) => ({
  ok: false as const,
  formError: 'It could not be saved.',
  fieldErrors: {},
  code: 'conflict',
  requestId: 'req-7',
  ...over,
});
const sent = (action: typeof startApplication, call = 0) => {
  const formData = action.mock.calls[call]?.[1];
  if (!formData) throw new Error('Nothing was sent');
  const { values = '', ...rest } = Object.fromEntries(formData) as Record<string, string>;
  return { rest, values: JSON.parse(values) as Record<string, unknown> };
};

beforeEach(() => {
  vi.resetAllMocks();
});

it('never puts what was typed in the address, even before the page is ready', () => {
  renderWithProviders(
    <StartApplicationForm
      memberTypes={individuals}
      branches={branches}
      languages={languages}
      defaultLanguage=""
    />,
  );
  expect(document.querySelector('form')).toHaveAttribute('method', 'post');
});

it('says so when a detail kept on another page stops the save', async () => {
  const stored = {
    firstName: 'Neema',
    middleName: '',
    lastName: 'Example',
    homeBranchId: HEAD_OFFICE,
    preferredLanguage: 'en',
    dateOfBirth: '1899-12-31',
    placeOfBirth: '',
    gender: '',
    maritalStatus: '',
    nationality: '',
    occupation: '',
  };
  renderWithProviders(
    <NameAndMembershipForm
      draft={{ memberId: MEMBER, rowVersion: 4 }}
      defaults={stored}
      branches={branches}
      languages={languages}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(/^Nothing was saved\. Something recorded elsewhere/);
  await waitFor(() => {
    expect(alert).toHaveFocus();
  });
  expect(saveNameAndMembership).not.toHaveBeenCalled();
});

describe('StartApplicationForm', () => {
  const show = (branchOptions = branches, memberTypes = individuals) =>
    renderWithProviders(
      <StartApplicationForm
        memberTypes={memberTypes}
        branches={branchOptions}
        languages={languages}
        defaultLanguage=""
        contextOrganisationId="org-1"
      />,
    );

  it('asks a group for its one name, and sends the type', async () => {
    startApplication.mockResolvedValue(failure());
    show(branches.slice(0, 1), [...individuals, { value: 'GROUP', label: 'Group' }]);
    await userEvent.type(screen.getByRole('textbox', { name: /First name/ }), 'Neema');
    await userEvent.click(screen.getByRole('combobox', { name: /Member type/ }));
    await userEvent.click(screen.getByRole('option', { name: 'Group' }));
    expect(screen.queryByRole('textbox', { name: /First name/ })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: /^Name/ }), 'Umoja Group');
    await userEvent.click(screen.getByRole('button', { name: 'Start application' }));
    await waitFor(() => {
      expect(startApplication).toHaveBeenCalledOnce();
    });
    expect(sent(startApplication).values).toMatchObject({
      memberType: 'GROUP',
      name: 'Umoja Group',
    });
  });

  it('starts on the type the by-laws admit when an individual is not one, with no choice', () => {
    show(branches, [{ value: 'CORPORATE', label: 'Corporate' }]);
    expect(screen.queryByRole('combobox', { name: /Member type/ })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Name/ })).toBeVisible();
  });

  it('names what is missing and sends nothing', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Start application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check the highlighted fields: First name, Last name, Home branch.',
    );
    expect(screen.getByRole('textbox', { name: /First name/ })).toHaveAccessibleDescription(
      'Enter the first name.',
    );
    expect(startApplication).not.toHaveBeenCalled();
  });

  it('says when the branches are not all there', () => {
    renderWithProviders(
      <StartApplicationForm
        memberTypes={individuals}
        branches={branches}
        branchesNote="Only the first 500 branches are listed."
        languages={languages}
        defaultLanguage="sw"
      />,
    );
    expect(screen.getByRole('combobox', { name: /Home branch/ })).toHaveAccessibleDescription(
      'Only the first 500 branches are listed.',
    );
    expect(screen.getByRole('combobox', { name: /Preferred language/ })).toHaveTextContent(
      'Swahili',
    );
  });

  it('chooses the only branch there is', () => {
    show(branches.slice(0, 1));
    expect(screen.getByRole('combobox', { name: /Home branch/ })).toHaveValue('Head Office');
  });

  it('keeps what was typed after a refusal, and sends the same key again', async () => {
    startApplication.mockResolvedValue(
      failure({ fieldErrors: { homeBranchId: "This branch isn't active. Choose another." } }),
    );
    show(branches.slice(0, 1));
    await userEvent.type(screen.getByRole('textbox', { name: /First name/ }), 'Neema');
    await userEvent.type(screen.getByRole('textbox', { name: /Last name/ }), 'Example');
    await userEvent.click(screen.getByRole('button', { name: 'Start application' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'It could not be saved. Reference: req-7',
    );
    const branch = screen.getByRole('combobox', { name: /Home branch/ });
    expect(branch).toHaveAccessibleDescription("This branch isn't active. Choose another.");
    await waitFor(() => {
      expect(branch).toHaveFocus();
    });
    expect(screen.getByRole('textbox', { name: /First name/ })).toHaveValue('Neema');

    await userEvent.click(screen.getByRole('button', { name: 'Start application' }));
    await waitFor(() => {
      expect(startApplication).toHaveBeenCalledTimes(2);
    });
    expect(sent(startApplication)).toMatchObject({
      rest: { contextOrganisationId: 'org-1' },
      values: { firstName: 'Neema', middleName: '', lastName: 'Example', preferredLanguage: '' },
    });
    expect(sent(startApplication, 1).rest.idempotencyKey).toBe(
      sent(startApplication).rest.idempotencyKey,
    );
  });

  it('says a lost answer is safe to try again', async () => {
    startApplication.mockRejectedValueOnce(new Error('ECONNRESET 10.0.0.1'));
    show(branches.slice(0, 1));
    await userEvent.type(screen.getByRole('textbox', { name: /First name/ }), 'Neema');
    await userEvent.type(screen.getByRole('textbox', { name: /Last name/ }), 'Example');
    await userEvent.click(screen.getByRole('button', { name: 'Start application' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("it's safe to retry");
    expect(alert).not.toHaveTextContent('ECONNRESET');
  });
});

const PERSON = {
  firstName: 'Amina',
  middleName: '',
  lastName: 'Draftee',
  dateOfBirth: '1990-02-01',
  placeOfBirth: '',
  gender: 'A_NEW_VALUE',
  maritalStatus: '',
  nationality: '',
  occupation: '',
  homeBranchId: HEAD_OFFICE,
  preferredLanguage: 'en',
};
const DRAFT = { memberId: MEMBER, rowVersion: 4 };

describe('NameAndMembershipForm', () => {
  it('shows its five fields, and sends the rest of the person as it was', async () => {
    saveNameAndMembership.mockResolvedValue(
      failure({ fieldErrors: { homeBranchId: "This branch isn't active. Choose another." } }),
    );
    renderWithProviders(
      <NameAndMembershipForm
        draft={DRAFT}
        defaults={PERSON}
        branches={branches}
        languages={languages}
      />,
    );
    expect([...screen.getAllByRole('textbox'), ...screen.getAllByRole('combobox')]).toHaveLength(5);
    await userEvent.type(screen.getByRole('textbox', { name: /Middle name/ }), 'Sample');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /Home branch/ })).toHaveFocus();
    });
    expect(sent(saveNameAndMembership).values).toEqual({ ...PERSON, middleName: 'Sample' });
  });
});

describe('PersonalDetailsForm', () => {
  const show = () =>
    renderWithProviders(
      <PersonalDetailsForm draft={DRAFT} defaults={PERSON} countries={countries} />,
    );

  it('sends every value it opened on, one it does not know included', async () => {
    savePersonalDetails.mockResolvedValue(failure());
    show();
    expect(screen.getByRole('combobox', { name: /Gender/ })).toHaveTextContent('A new value');
    await userEvent.type(screen.getByRole('textbox', { name: /Occupation/ }), 'Teacher');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(savePersonalDetails).toHaveBeenCalledOnce();
    });
    expect(sent(savePersonalDetails)).toMatchObject({
      rest: { memberId: MEMBER, rowVersion: '4' },
      values: { gender: 'A_NEW_VALUE', occupation: 'Teacher', dateOfBirth: '1990-02-01' },
    });
  });

  it('says when personal details count as added, for an application alone', () => {
    const note = /count as added/;
    const { unmount } = show();
    expect(screen.getByText(note)).toBeInTheDocument();
    unmount();
    renderWithProviders(
      <PersonalDetailsForm
        draft={{ ...DRAFT, proposes: true }}
        defaults={PERSON}
        countries={countries}
      />,
    );
    expect(screen.queryByText(note)).toBeNull();
  });

  it('offers a reload when the application changed, and keeps what was typed until then', async () => {
    savePersonalDetails.mockResolvedValue(
      failure({ code: 'member.stale', formError: 'This application changed.' }),
    );
    show();
    await userEvent.type(screen.getByRole('textbox', { name: /Occupation/ }), 'Teacher');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('link', { name: 'Reload without saving' })).toHaveAttribute(
      'href',
      `/members/${MEMBER}/edit/personal`,
    );
    expect(screen.getByRole('textbox', { name: /Occupation/ })).toHaveValue('Teacher');
  });

  it('takes the focus to a refusal that names no field', async () => {
    savePersonalDetails.mockResolvedValue(failure({ code: 'idempotency_key_reused' }));
    show();
    await userEvent.type(screen.getByRole('textbox', { name: /Occupation/ }), 'Teacher');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const alert = await screen.findByRole('alert');
    await waitFor(() => {
      expect(alert).toHaveFocus();
    });
    expect(within(alert).getByRole('link', { name: 'Reload without saving' })).toBeInTheDocument();
  });

  it('refuses a date typed halfway, which the browser reports as none', async () => {
    show();
    const date = screen.getByLabelText<HTMLInputElement>(/Date of birth/);
    fireEvent.change(date, { target: { value: '' } });
    Object.defineProperty(date, 'validity', { value: { badInput: true }, configurable: true });
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check the highlighted fields: Date of birth.',
    );
    expect(date).toHaveAccessibleDescription('Enter the whole date, or clear it.');
    expect(date).toHaveFocus();
    expect(savePersonalDetails).not.toHaveBeenCalled();

    // Cleared for good, it is saved as none.
    savePersonalDetails.mockResolvedValue(failure());
    Object.defineProperty(date, 'validity', { value: { badInput: false }, configurable: true });
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(savePersonalDetails).toHaveBeenCalledOnce();
    });
    expect(sent(savePersonalDetails).values).toMatchObject({ dateOfBirth: '' });
  });

  it('goes back to the record on Cancel', () => {
    show();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      `/members/${MEMBER}`,
    );
  });
});

describe('AddressesForm', () => {
  const blank = {
    line1: '',
    line2: '',
    locality: '',
    region: '',
    postalCode: '',
    countryCode: 'KE',
  };

  const show = (only?: 'physical' | 'postal', physical = blank) =>
    renderWithProviders(
      <AddressesForm
        draft={DRAFT}
        defaults={{ physical, postal: blank }}
        only={only}
        countries={countries}
      />,
    );
  const line1 = () => screen.getByRole('textbox', { name: /Line 1/ });

  it('takes both addresses in two steps, and saves them together', async () => {
    saveAddresses.mockResolvedValue(failure());
    show();
    expect(screen.getByRole('heading', { name: 'Physical address' })).toBeInTheDocument();
    await userEvent.type(line1(), '1 Example Lane');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('heading', { name: 'Postal address' })).toHaveFocus();
    expect(line1()).toHaveValue('');
    await userEvent.type(line1(), 'P.O. Box 1');
    await userEvent.click(screen.getByRole('button', { name: 'Save addresses' }));
    await waitFor(() => {
      expect(saveAddresses).toHaveBeenCalledOnce();
    });
    expect(sent(saveAddresses)).toMatchObject({
      rest: { memberId: MEMBER, rowVersion: '4' },
      values: { physical: { line1: '1 Example Lane' }, postal: { line1: 'P.O. Box 1' } },
    });
  });

  it('keeps a step until it is right', async () => {
    show();
    await userEvent.type(screen.getByRole('textbox', { name: /Postal code/ }), '40100');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check the highlighted fields: Line 1.',
    );
    expect(line1()).toHaveAccessibleDescription(
      'Enter the first line, or clear the rest of this address.',
    );
    expect(line1()).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Physical address' })).toBeInTheDocument();
  });

  it('returns to the step a refusal is about', async () => {
    saveAddresses.mockResolvedValue(
      failure({ fieldErrors: { 'physical.countryCode': 'Choose a country.' } }),
    );
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save addresses' }));
    expect(await screen.findByRole('heading', { name: 'Physical address' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /Country/ })).toHaveFocus();
    });
    expect(screen.getByRole('alert')).toHaveTextContent('It could not be saved.');
  });

  it('edits one address, and sends the other as it was', async () => {
    saveAddresses.mockResolvedValue(failure());
    show('postal', { ...blank, line1: '1 Example Lane' });
    expect(screen.getAllByRole('textbox')).toHaveLength(5);
    await userEvent.type(line1(), 'P.O. Box 1');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(saveAddresses).toHaveBeenCalledOnce();
    });
    expect(sent(saveAddresses).values).toMatchObject({
      physical: { line1: '1 Example Lane' },
      postal: { line1: 'P.O. Box 1' },
    });
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      `/members/${MEMBER}/addresses`,
    );
  });
});

describe('IdentityForm of a joint member', () => {
  it('has room for an email address only', () => {
    renderWithProviders(
      <IdentityForm
        draft={{ memberId: MEMBER, rowVersion: 4 }}
        memberType="JOINT"
        defaults={identityDefaults([])}
        country="KE"
      />,
    );
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Email' })).toBeVisible();
    expect(screen.queryByText('Identity numbers')).not.toBeInTheDocument();
  });
});

describe('IdentityForm', () => {
  it('asks for a number with its expiry date, and sends the phone as E.164', async () => {
    saveIdentity.mockResolvedValue(failure({ fieldErrors: { phone: 'Check the number.' } }));
    renderWithProviders(
      <IdentityForm
        draft={{ memberId: MEMBER, rowVersion: 4 }}
        memberType="INDIVIDUAL"
        defaults={{
          registrationNumber: '',
          nationalId: '',
          nationalIdExpiresOn: '2030-12-31',
          passport: '',
          passportExpiresOn: '',
          taxId: '',
          phone: '',
          email: '',
        }}
        country="KE"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Check the highlighted fields: National ID.',
    );
    expect(saveIdentity).not.toHaveBeenCalled();

    await userEvent.type(screen.getByRole('textbox', { name: 'National ID' }), '1234-5678');
    const phone = screen.getByRole('textbox', { name: 'Phone' });
    await userEvent.type(phone, '0700 000 19');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(phone).toHaveAccessibleDescription(PHONE_INVALID);
    });
    expect(saveIdentity).not.toHaveBeenCalled();
    await userEvent.type(phone, '9');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(phone).toHaveAccessibleDescription('Check the number.');
    });
    expect(phone).toHaveFocus();
    expect(sent(saveIdentity)).toMatchObject({
      rest: { memberId: MEMBER, rowVersion: '4' },
      values: {
        nationalId: '1234-5678',
        nationalIdExpiresOn: '2030-12-31',
        phone: '+254700000199',
      },
    });
  });
});
