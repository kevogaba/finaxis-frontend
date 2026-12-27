import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Save = (previous: unknown, formData: FormData) => Promise<unknown>;
const { create } = vi.hoisted(() => ({ create: vi.fn<Save>() }));
vi.mock('../file-layout-actions', () => ({ createFileLayout: create }));

const { FileLayoutWizard } = await import('./file-layout-wizard');

beforeEach(() => {
  create.mockReset().mockResolvedValue({ ok: true });
});

type User = ReturnType<typeof userEvent.setup>;
const next = (user: User) => user.click(screen.getByRole('button', { name: 'Continue' }));
const pick = async (user: User, label: RegExp, option: RegExp) => {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
};
const step = (name: string) => screen.findByRole('heading', { level: 2, name });

async function start(use: RegExp) {
  const user = userEvent.setup();
  renderWithProviders(<FileLayoutWizard contextOrganisationId="org" />);
  await pick(user, /Used for/, use);
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Bank');
  await user.type(screen.getByRole('textbox', { name: 'Code' }), 'bank');
  return user;
}

const sent = () => {
  const formData = create.mock.calls[0]?.[1];
  return JSON.parse((formData?.get('values') ?? '{}') as string) as Record<string, unknown>;
};

describe('FileLayoutWizard', () => {
  it('asks what the file is before anything else', async () => {
    const user = userEvent.setup();
    renderWithProviders(<FileLayoutWizard contextOrganisationId="org" />);
    expect(screen.queryByRole('button', { name: 'Choose a sample' })).toBeNull();
    await next(user);
    expect(
      await screen.findByText('Check the highlighted fields: Used for, Name, Code.'),
    ).toBeInTheDocument();
  });

  it('fills itself in from a sample, and shows how its lines are read', async () => {
    const user = await start(/Deductions made/);
    await user.upload(
      screen.getByLabelText('Sample file', { selector: 'input' }),
      new File(['Pay No;Name;Sum\nP1;A Person;1.500,00\n;B Person;20,00'], 'may.csv'),
    );
    expect(await screen.findByText('may.csv')).toBeInTheDocument();
    await next(user);
    await step('How it is written');
    expect(screen.getByText(/Headings found in the sample: Pay No, Name, Sum\./)).toBeVisible();
    expect(screen.getByRole('combobox', { name: /separated by/ })).toHaveTextContent('Semicolons');
    expect(screen.getByRole('combobox', { name: /Decimal mark/ })).toHaveTextContent('Comma');
    // Only a statement has dates.
    expect(screen.queryByRole('combobox', { name: /Dates look like/ })).toBeNull();
    await next(user);
    await step('The columns');
    expect(screen.getByText('First line: P1')).toBeInTheDocument();
    await pick(user, /What column 1 is/, /Payroll number/);
    await pick(user, /What column 3 is/, /Amount/);
    await next(user);
    await step('Try it');
    expect(screen.getByText(/1 line of 2 can't be read this way/)).toBeInTheDocument();
    expect(screen.getByText('Line 3: It has no payroll number.')).toBeInTheDocument();
    const read = screen.getByRole('table', { name: 'The sample as read' });
    expect(within(read).getByRole('row', { name: 'P1 1500.00' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save layout' }));
    expect(sent()).toMatchObject({ code: 'BANK', kind: 'CHECKOFF_REMITTANCE', fromSample: true });
  });

  it('takes typed columns, added, moved and removed', async () => {
    const user = await start(/Deduction lists/);
    await next(user);
    await step('How it is written');
    await next(user);
    await step('The columns');
    await user.type(screen.getByRole('textbox', { name: 'Heading 1' }), 'Staff');
    await user.type(screen.getByRole('textbox', { name: 'Heading 2' }), 'Sum');
    await user.click(screen.getByRole('button', { name: 'Add column' }));
    await user.click(screen.getByRole('button', { name: 'Add column' }));
    await user.click(screen.getByRole('button', { name: 'Remove column 4' }));
    await user.type(screen.getByRole('textbox', { name: 'Heading 3' }), 'Kind');
    await pick(user, /What column 3 is/, /same text on every line/);
    await user.type(screen.getByRole('textbox', { name: 'Text in column 3' }), 'SACCO');
    await user.click(screen.getByRole('button', { name: 'Move column 3 up' }));
    await next(user);
    await step('Try it');
    expect(screen.getByRole('region', { name: 'Example file' })).toHaveTextContent(
      'Staff,Kind,Sum P-1024,SACCO,1500.00',
    );
  });

  it('shows the codes to type only for a column that has them', async () => {
    const user = await start(/Statements/);
    await next(user);
    await step('How it is written');
    await user.click(screen.getByRole('combobox', { name: /Dates look like/ }));
    await user.click(await screen.findByRole('option', { name: '28/12/2026' }));
    await next(user);
    await step('The columns');
    expect(screen.queryByRole('textbox', { name: 'Money in is marked' })).toBeNull();
    await pick(user, /What column 4 is/, /In or out/);
    await pick(user, /What column 3 is/, /Amount/);
    expect(screen.getByRole('textbox', { name: 'Money in is marked' })).toBeInTheDocument();
    await next(user);
    expect(await screen.findByText('Enter what the file writes for money in.')).toBeInTheDocument();
  });
});
