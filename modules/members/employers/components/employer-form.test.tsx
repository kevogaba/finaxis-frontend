import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Save = (previous: unknown, formData: FormData) => Promise<unknown>;
const { register, change } = vi.hoisted(() => ({ register: vi.fn<Save>(), change: vi.fn<Save>() }));
vi.mock('../employer-actions', () => ({ registerEmployer: register, changeEmployer: change }));

const { ChangeEmployerForm, RegisterEmployerForm } = await import('./employer-form');

const ID = '2a000000-0000-4000-8000-000000000001';
const failure = (over: Record<string, unknown>) => ({
  ok: false,
  formError: 'No.',
  fieldErrors: {},
  code: null,
  requestId: null,
  ...over,
});
const valuesOf = (save: typeof register): unknown =>
  JSON.parse((save.mock.calls[0]?.[1].get('values') ?? '{}') as string);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('RegisterEmployerForm', () => {
  it('asks for a code and a name, and leaves the check-off code optional', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RegisterEmployerForm contextOrganisationId="org" />);
    await user.click(screen.getByRole('button', { name: 'Register employer' }));
    expect(await screen.findByText("Enter the employer's code.")).toBeInTheDocument();
    expect(screen.getByText('Check the highlighted fields: Code, Name.')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('puts a code that is taken at its field', async () => {
    register.mockResolvedValue(
      failure({ fieldErrors: { code: 'Another employer has this code.' } }),
    );
    const user = userEvent.setup();
    renderWithProviders(<RegisterEmployerForm contextOrganisationId="org" />);
    await user.type(screen.getByRole('textbox', { name: 'Code' }), 'tea-01');
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Sample Tea Factory');
    await user.click(screen.getByRole('button', { name: 'Register employer' }));
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Code' })).toHaveAccessibleDescription(
        'Another employer has this code.',
      );
    });
    expect(valuesOf(register)).toEqual({
      code: 'TEA-01',
      name: 'Sample Tea Factory',
      checkOffCode: '',
    });
  });
});

describe('ChangeEmployerForm', () => {
  const show = () => {
    renderWithProviders(
      <ChangeEmployerForm
        employerId={ID}
        rowVersion={3}
        defaults={{ name: 'Sample Tea Factory', checkOffCode: 'TF/100' }}
        contextOrganisationId="org"
      />,
    );
  };

  it('says that clearing the check-off code removes it', () => {
    show();
    expect(screen.getByRole('textbox', { name: 'Check-off code' })).toHaveAccessibleDescription(
      /Clear it to remove it/,
    );
    expect(screen.queryByRole('textbox', { name: 'Code' })).toBeNull();
  });

  it('offers to reload when the employer changed meanwhile', async () => {
    change.mockResolvedValue(failure({ code: 'member.employer_stale', formError: 'It changed.' }));
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole('textbox', { name: 'Name' }), ' Ltd');
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findByText(/It changed\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reload without saving' })).toHaveAttribute(
      'href',
      `/members/employers/${ID}/edit`,
    );
    const sent = change.mock.calls[0]?.[1];
    expect(sent?.get('employerId')).toBe(ID);
    expect(sent?.get('rowVersion')).toBe('3');
  });
});
