import { describe, expect, it } from 'vitest';
import { changeFileTypes, replaceable } from './change-files';

const types = (memberType: string) => changeFileTypes(memberType).map(({ value }) => value);

describe('changeFileTypes', () => {
  it('is every document a change takes, the signed form too, but never a payment', () => {
    expect(types('INDIVIDUAL')).toEqual([
      'PHOTO',
      'SIGNATURE',
      'ID_SCAN',
      'MANDATE',
      'SIGNED_FORM',
    ]);
    expect(types('CORPORATE')).toContain('REGISTRATION_CERTIFICATE');
  });
});

describe('replaceable', () => {
  const held = (id: string, type: string) => ({ id, type, uploadedAt: '2026-01-12T08:44:00Z' });
  it('offers what the member has of the type, by the day it was added', () => {
    const documents = [held('a', 'ID_SCAN'), held('b', 'MANDATE'), held('c', 'PHOTO')];
    expect(replaceable('ID_SCAN', documents, () => '12 Jan 2026')).toEqual([
      { value: 'a', label: 'Identity document added 12 Jan 2026' },
    ]);
    // There is one photo: it is replaced without being named.
    expect(replaceable('PHOTO', documents, () => '')).toEqual([]);
  });
});
