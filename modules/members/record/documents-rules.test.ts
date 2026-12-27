import { describe, expect, it } from 'vitest';
import {
  documentHasDetails,
  documentLabel,
  documentName,
  documentTypeOptions,
  holdsDocumentView,
  fileSummary,
  opensDocument,
} from './documents-rules';

const of = (type: string) => ({ type });
const values = (memberType: string, stored: { type: string }[] = []) =>
  documentTypeOptions(memberType, stored).map(({ value }) => value);

describe('the documents of a member', () => {
  it('offers a registration certificate and a permission to join only to a group or a company', () => {
    expect(values('INDIVIDUAL')).toEqual([
      'PHOTO',
      'SIGNATURE',
      'ID_SCAN',
      'PROOF_OF_PAYMENT',
      'MANDATE',
    ]);
    for (const type of ['REGISTRATION_CERTIFICATE', 'ADMISSION_PERMISSION']) {
      expect(values('JOINT')).not.toContain(type);
      expect(values('GROUP')).toContain(type);
      expect(values('CORPORATE')).toContain(type);
    }
  });

  it('leaves out a type there are five of, but never one that replaces', () => {
    const five = (type: string) => Array.from({ length: 5 }, () => of(type));
    expect(values('INDIVIDUAL', five('ID_SCAN').slice(1))).toContain('ID_SCAN');
    expect(values('INDIVIDUAL', five('ID_SCAN'))).not.toContain('ID_SCAN');
    expect(values('INDIVIDUAL', [of('PHOTO')])).toContain('PHOTO');
  });

  it('names a type it doesn’t know, and tells two of one type apart', () => {
    expect(documentLabel('ADMISSION_PERMISSION')).toBe('Permission to join');
    expect(documentLabel('SIGNED_FORM')).toBe('Signed form');
    const scan = of('ID_SCAN');
    expect(documentName(scan, [scan], '1 Sep')).toBe('Identity document');
    expect(documentName(scan, [scan, of('ID_SCAN')], '1 Sep')).toBe(
      'Identity document added 1 Sep',
    );
  });

  it('knows which have something to change beside the file', () => {
    expect(documentHasDetails({ type: 'PHOTO', expiresOn: null })).toBe(false);
    expect(documentHasDetails({ type: 'PHOTO', expiresOn: '01-01-2030' })).toBe(true);
    expect(documentHasDetails({ type: 'PROOF_OF_PAYMENT', expiresOn: null })).toBe(true);
    expect(documentHasDetails({ type: 'ID_SCAN', expiresOn: null })).toBe(true);
  });

  it('opens the sensitive ones at the branch the code is held', () => {
    const holder = {
      permissions: [],
      tenantPermissions: [],
      branchPermissions: { 'member_document.view': ['b-1'] },
    };
    expect(holdsDocumentView(holder, 'b-1')).toBe(true);
    expect(holdsDocumentView(holder, 'b-2')).toBe(false);
  });
});

describe('a stored file', () => {
  it('is opened as the platform says, and by the role where it does not', () => {
    const scan = { type: 'ID_SCAN', mayOpen: undefined };
    expect(opensDocument({ ...scan, mayOpen: true }, false)).toBe(true);
    expect(opensDocument({ ...scan, mayOpen: false }, true)).toBe(false);
    expect(opensDocument(scan, false)).toBe(false);
    expect(opensDocument(scan, true)).toBe(true);
    expect(opensDocument({ type: 'PHOTO', mayOpen: undefined }, false)).toBe(true);
  });

  it.each([
    ['application/pdf', 348_160, 'PDF, 340 KB'],
    ['image/jpeg', 12, 'JPEG image, 1 KB'],
    ['image/png', 1_572_864, 'PNG image, 1.5 MB'],
    ['image/heic', 2048, '2 KB'],
    [null, null, null],
  ])('says what %s of %s bytes will be', (contentType, sizeBytes, said) => {
    expect(fileSummary({ contentType, sizeBytes })).toBe(said);
  });
});
