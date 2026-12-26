import { beforeEach, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Save = (previous: unknown, formData: FormData) => Promise<unknown>;
const { addChangeFile } = vi.hoisted(() => ({ addChangeFile: vi.fn<Save>() }));
vi.mock('../change-file-actions', () => ({ addChangeFile }));
vi.mock('../../applications/application-actions', () => ({}));

const { ChangeFileForm } = await import('./change-file-form');

const SCAN = '1e600000-0000-4000-8000-000000000002';
const base = {
  memberId: 'm-1',
  rowVersion: 4,
  options: [
    { value: 'PHOTO', label: 'Photo' },
    { value: 'ID_SCAN', label: 'Identity document' },
    { value: 'SIGNED_FORM', label: 'Signed form' },
  ],
  held: [
    { id: SCAN, type: 'ID_SCAN', uploadedAt: '2026-01-12T08:44:00Z' },
    { id: 'p', type: 'PHOTO', uploadedAt: '2026-01-12T08:44:00Z' },
  ],
  timeZone: 'Africa/Nairobi',
  backHref: '/members/m-1/documents',
  contextOrganisationId: 'org-1',
};
const user = userEvent.setup();
const pick = async (field: RegExp, option: RegExp) => {
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(screen.getByRole('option', { name: option }));
};
const press = async (name: string) => {
  await user.click(screen.getByRole('button', { name }));
  await waitFor(() => {
    expect(addChangeFile).toHaveBeenCalled();
  });
  return addChangeFile.mock.calls.at(-1)?.[1];
};

beforeEach(() => {
  addChangeFile.mockReset().mockResolvedValue({
    ok: false,
    formError: 'No.',
    fieldErrors: {},
    code: 'conflict',
    requestId: null,
  });
});

it('proposes a document, and forgets what it replaces when it becomes another type', async () => {
  renderWithProviders(<ChangeFileForm {...base} />);
  await pick(/^Document/, /Identity document/);
  await pick(/Takes the place of/, /added 12 Jan 2026/);
  await pick(/^Document/, /Signed form/);
  expect(screen.queryByRole('combobox', { name: /Takes the place of/ })).not.toBeInTheDocument();
  await user.upload(
    screen.getByLabelText(/File/),
    new File(['%PDF'], 'form.pdf', { type: 'application/pdf' }),
  );
  const sent = await press('Propose change');
  expect(sent?.get('proposes')).toBe('1');
  expect(sent?.has('changeId')).toBe(false);
  expect(JSON.parse(sent?.get('values') as string)).toMatchObject({
    documentType: 'SIGNED_FORM',
    replaces: '',
  });
});

it('adds a document to a change, and says that a photo takes the place of the one on record', async () => {
  renderWithProviders(<ChangeFileForm {...base} change={{ id: 'c-1' }} />);
  await pick(/^Document/, /Photo/);
  expect(screen.getByRole('note')).toHaveTextContent(/takes the place of the photo on record/);
  await user.upload(
    screen.getByLabelText(/File/),
    new File(['x'], 'photo.png', { type: 'image/png' }),
  );
  expect((await press('Add document'))?.get('changeId')).toBe('c-1');
});
