import { describe, expect, it } from 'vitest';
import {
  documentDetails,
  documentDetailsWire,
  documentFormSchema,
  fileProblem,
  MAX_DOCUMENT_BYTES,
  uploadPath,
} from './documents-schema';

const file = (type: string, size = 4) => new File([new Uint8Array(size)], 'scan', { type });

describe('fileProblem', () => {
  it.each([
    [null, 'Choose a file.'],
    [file('image/png', 0), 'This file is empty. Choose another.'],
    [file('image/heic'), 'Choose a JPEG, PNG or PDF file.'],
    [file(''), 'Choose a JPEG, PNG or PDF file.'],
    [
      file('application/pdf', MAX_DOCUMENT_BYTES + 1),
      'This file is larger than 5 MB. Choose a smaller one.',
    ],
    [file('application/pdf', MAX_DOCUMENT_BYTES), null],
  ])('%o: %s', (given, problem) => {
    expect(fileProblem(given)).toBe(problem);
  });
});

describe('a new document', () => {
  it('needs what it is and a file, and says a date that can’t be one', () => {
    const issues = documentFormSchema.safeParse({
      documentType: '',
      expiresOn: '0000-01-01',
      file: null,
    }).error?.issues;
    expect(issues?.map(({ path }) => path.join('.'))).toEqual([
      'documentType',
      'expiresOn',
      'file',
    ]);
  });

  it('goes to its type, with a last day only where it has one', () => {
    const values = { documentType: 'ID_SCAN', expiresOn: '2030-01-31' };
    expect(uploadPath(values, 4)).toBe('/documents/ID_SCAN?row_version=4&expires_on=31-01-2030');
    expect(uploadPath({ ...values, documentType: 'PHOTO' }, 4)).toBe(
      '/documents/PHOTO?row_version=4',
    );
    expect(uploadPath({ ...values, expiresOn: '' }, 4)).toBe('/documents/ID_SCAN?row_version=4');
  });
});

it('sends back what an edit doesn’t show, so that it isn’t cleared', () => {
  const stored = {
    id: 'd-1',
    type: 'PROOF_OF_PAYMENT',
    paymentReference: 'MP 77',
    expiresOn: '31-01-2030',
    uploadedAt: '2026-09-07T07:28:00Z',
    referenceWithheld: false,
    uploadedBy: null,
    contentType: null,
    sizeBytes: null,
    mayOpen: undefined,
  };
  expect(documentDetailsWire(documentDetails(stored))).toEqual({
    expires_on: '31-01-2030',
    payment_reference: 'MP 77',
  });
  expect(documentDetailsWire({ expiresOn: '', paymentReference: '' })).toEqual({});
});
