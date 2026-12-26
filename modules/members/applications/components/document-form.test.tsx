import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';

type Save = (previous: unknown, formData: FormData) => Promise<unknown>;
const { addDocument, saveDocumentDetails } = vi.hoisted(() => ({
  addDocument: vi.fn<Save>(),
  saveDocumentDetails: vi.fn<Save>(),
}));
vi.mock('../application-actions', () => ({ addDocument, saveDocumentDetails }));

const { DocumentDetailsForm, DocumentForm } = await import('./document-form');

const refused = {
  ok: false,
  formError: 'No.',
  fieldErrors: {},
  code: 'conflict',
  requestId: null,
};
const base = { draft: { memberId: 'm-1', rowVersion: 4 }, contextOrganisationId: 'org-1' };
const options = [
  { value: 'PHOTO', label: 'Photo' },
  { value: 'ID_SCAN', label: 'Identity document' },
  { value: 'PROOF_OF_PAYMENT', label: 'Proof of payment' },
];
const choose = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(screen.getByRole('combobox', { name: /Document/ }));
  await user.click(screen.getByRole('option', { name }));
};

beforeEach(() => {
  vi.clearAllMocks();
  addDocument.mockResolvedValue(refused);
  saveDocumentDetails.mockResolvedValue(refused);
});

describe('DocumentForm', () => {
  it('checks the file, and sends it beside what it is', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderWithProviders(<DocumentForm {...base} options={options} recorded={['PHOTO']} />);
    await user.click(screen.getByRole('button', { name: 'Add document' }));
    expect(
      await screen.findByText('Check the highlighted fields: Document, File.'),
    ).toBeInTheDocument();

    const input = screen.getByLabelText(/File/);
    await user.upload(input, new File(['x'], 'photo.heic', { type: 'image/heic' }));
    expect(await screen.findByText('Choose a JPEG, PNG or PDF file.')).toBeInTheDocument();
    const scan = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' });
    await user.upload(input, scan);
    await choose(user, 'Identity document');
    expect(screen.getByLabelText(/Valid until/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add document' }));
    await waitFor(() => {
      expect(addDocument).toHaveBeenCalledOnce();
    });
    const sent = addDocument.mock.calls[0]?.[1];
    expect((sent?.get('file') as File).name).toBe('scan.pdf');
    expect(JSON.parse(sent?.get('values') as string)).toMatchObject({ documentType: 'ID_SCAN' });
  });

  it('takes a refusal to a field that was shown after the page opened', async () => {
    addDocument.mockResolvedValue({ ...refused, fieldErrors: { expiresOn: 'This has expired.' } });
    const user = userEvent.setup();
    renderWithProviders(<DocumentForm {...base} options={options} recorded={[]} />);
    await choose(user, 'Identity document');
    const scan = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText(/File/), scan);
    await user.click(screen.getByRole('button', { name: 'Add document' }));
    expect(await screen.findByText('This has expired.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Valid until/)).toHaveFocus();
  });

  it('warns before the one on record is replaced, and says where a reference goes', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DocumentForm {...base} options={options} recorded={['PHOTO']} />);
    await choose(user, 'Photo');
    expect(screen.getByRole('alert')).toHaveTextContent(/takes the place of the photo on record/);
    expect(screen.queryByLabelText(/Valid until/)).not.toBeInTheDocument();
    await choose(user, 'Proof of payment');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/enter the payment reference once/)).toBeInTheDocument();
  });
});

it('edits what a document has, and sends the rest back as it was', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <DocumentDetailsForm
      {...base}
      documentId="d-1"
      type="PROOF_OF_PAYMENT"
      defaults={{ expiresOn: '', paymentReference: '' }}
    />,
  );
  expect(screen.queryByLabelText(/Valid until/)).not.toBeInTheDocument();
  await user.type(screen.getByRole('textbox', { name: /Payment reference/ }), 'MP 77');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => {
    expect(saveDocumentDetails).toHaveBeenCalledOnce();
  });
  const sent = saveDocumentDetails.mock.calls[0]?.[1];
  expect(sent?.get('documentId')).toBe('d-1');
  expect(JSON.parse(sent?.get('values') as string)).toEqual({
    expiresOn: '',
    paymentReference: 'MP 77',
  });
});
