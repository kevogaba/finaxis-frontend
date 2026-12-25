import { describe, expect, it } from 'vitest';
import type { RelatedParty } from '../record/member-record-contract';
import {
  blankParty,
  isMinorOn,
  kindAt,
  kindState,
  noRoomFor,
  relatedPartiesDefaults,
  relatedPartiesFormSchema,
  relatedPartiesWire,
  shareTotal,
  type PartyFormValues,
} from './related-parties-schema';

const TODAY = '2026-09-07';
const kin = (over: Partial<PartyFormValues> = {}): PartyFormValues => ({
  ...blankParty('NEXT_OF_KIN'),
  fullName: 'Otieno Sample',
  relationship: 'Spouse',
  ...over,
});
const nominee = (over: Partial<PartyFormValues> = {}): PartyFormValues => ({
  ...kin({ contact: '+254700000102', share: '100', dateOfBirth: '1985-05-02' }),
  kind: 'NOMINEE',
  ...over,
});
const problems = (parties: PartyFormValues[], today: string | null = TODAY) => {
  const parsed = relatedPartiesFormSchema(today).safeParse({ parties });
  return parsed.success
    ? {}
    : Object.fromEntries(parsed.error.issues.map(({ path, message }) => [path.join('.'), message]));
};
const stored = (over: Partial<RelatedParty> = {}): RelatedParty => ({
  id: 'p-1',
  kind: 'NEXT_OF_KIN',
  fullName: 'Otieno Sample',
  relationship: 'Spouse',
  contact: null,
  allocationPercent: null,
  dateOfBirth: null,
  guardianName: null,
  guardianContact: null,
  identificationType: null,
  identificationNumber: null,
  ...over,
});

describe('isMinorOn', () => {
  it('turns eighteen on the birthday, the last of February for a leap day', () => {
    expect(isMinorOn('2008-09-08', TODAY)).toBe(true);
    expect(isMinorOn('2008-09-07', TODAY)).toBe(false);
    expect(isMinorOn('2008-02-29', '2026-02-27')).toBe(true);
    expect(isMinorOn('2008-02-29', '2026-02-28')).toBe(false);
  });

  it('makes nothing of a date that is not one', () => {
    expect(isMinorOn('', TODAY)).toBe(false);
  });
});

describe('relatedPartiesFormSchema', () => {
  it('checks a contact that looks like a phone number, and writes it as E.164', () => {
    const parse = (contact: string, own?: number) =>
      relatedPartiesFormSchema(TODAY, own, 'KE').safeParse({
        parties: [kin({ contact, guardianName: 'Asha Sample', guardianContact: contact })],
      });
    expect(parse('0700 000 102').data?.parties[0]).toMatchObject({
      contact: '+254700000102',
      guardianContact: '+254700000102',
    });
    expect(parse('P.O. Box 40200-00100').data?.parties[0]?.contact).toBe('P.O. Box 40200-00100');
    expect(parse('0700 000 10').error?.issues.map(({ path }) => path.join('.'))).toEqual([
      'parties.0.contact',
      'parties.0.guardianContact',
    ]);
    // Somebody the form doesn't show is sent as stored.
    expect(parse('0700 000 10', 1).data?.parties[0]?.contact).toBe('0700 000 10');
  });

  it('never takes a contact as the platform hides it', () => {
    const hidden = '*********0102';
    expect(
      problems([kin({ contact: hidden, guardianName: 'Asha', guardianContact: hidden })]),
    ).toEqual({
      'parties.0.contact': 'Part of this is hidden. Type all of it.',
      'parties.0.guardianContact': 'Part of this is hidden. Type all of it.',
    });
  });

  it('takes nobody at all, and a next of kin by name and relationship alone', () => {
    expect(problems([])).toEqual({});
    expect(problems([kin()])).toEqual({});
  });

  it('names everything a nominee is missing, each at its field', () => {
    expect(
      problems([kin(), nominee({ fullName: ' ', contact: '', share: '', dateOfBirth: '' })]),
    ).toEqual({
      'parties.1.fullName': 'Enter the full name.',
      'parties.1.contact': 'Enter a contact.',
      'parties.1.share': 'Enter a share from 0.01 to 100, with at most two decimals.',
      'parties.1.dateOfBirth': 'Enter the date of birth.',
    });
  });

  it.each(['0', '0.00', '100.01', '33.333', '-5', 'half', '1e1'])(
    'refuses %s as a share',
    (share) => {
      expect(Object.keys(problems([nominee({ share })]))).toEqual(['parties.0.share']);
    },
  );

  it('lets a draft’s shares stay under 100, and never over', () => {
    expect(problems([nominee({ share: '33.33' }), nominee({ share: '33.33' })])).toEqual({});
    expect(problems([nominee({ share: '60' }), kin(), nominee({ share: '40.01' })])).toEqual({
      'parties.2.share': 'The shares come to 100.01%. Together they can be at most 100.00%.',
    });
  });

  it('checks one person alone for their own form, with everybody’s shares', () => {
    const own = (index: number, ...parties: PartyFormValues[]) => {
      const parsed = relatedPartiesFormSchema(TODAY, index).safeParse({ parties });
      return parsed.success ? [] : parsed.error.issues.map(({ path }) => path.join('.'));
    };
    expect(own(1, nominee({ contact: '', share: '60' }), nominee({ share: '40' }))).toEqual([]);
    // The one on the page is the one that can be mended, wherever they are in the list.
    expect(own(0, nominee({ share: '60' }), nominee({ share: '60' }))).toEqual(['parties.0.share']);
  });

  it('checks and rewrites only the part of a nominee their page shows', () => {
    const parse = (part: 'person' | 'share', over: Partial<PartyFormValues>) => {
      const old = {
        contact: '0700 000 10',
        guardianName: 'Asha Sample',
        guardianContact: '0711 000 10',
      };
      return relatedPartiesFormSchema(TODAY, 0, 'KE', part).safeParse({
        parties: [nominee({ ...old, ...over })],
      });
    };
    const wrong = (...args: Parameters<typeof parse>) =>
      parse(...args).error?.issues.map(({ path }) => path.join('.'));
    expect(wrong('person', {})).toEqual(['parties.0.guardianContact']);
    expect(wrong('share', {})).toEqual(['parties.0.contact']);
    expect(parse('person', { guardianContact: '0711 000 103' }).data?.parties[0]).toMatchObject({
      contact: '0700 000 10',
      guardianContact: '+254711000103',
    });
    expect(parse('share', { contact: '0700 000 102' }).data?.parties[0]).toMatchObject({
      contact: '+254700000102',
      guardianContact: '0711 000 10',
    });
    // Only a nominee is edited in parts: anybody else is one form.
    expect(
      relatedPartiesFormSchema(TODAY, 0, 'KE', 'person').safeParse({
        parties: [kin({ contact: '0700 000 10' })],
      }).success,
    ).toBe(false);
  });

  it('asks for a guardian when a nominee is under eighteen, and for both halves of one', () => {
    const child = { dateOfBirth: '2015-09-09' };
    expect(problems([nominee(child)])).toEqual({
      'parties.0.guardianName': "Enter the guardian's name. This nominee is under 18.",
      'parties.0.guardianContact': "Enter the guardian's contact.",
    });
    expect(problems([nominee({ ...child, guardianName: 'Otieno Sample' })])).toEqual({
      'parties.0.guardianContact': "Enter the guardian's contact.",
    });
    // Only a nominee needs one, and the server leaves the age to the platform.
    expect(problems([kin(child)])).toEqual({});
    expect(problems([nominee(child)], null)).toEqual({});
  });

  it('checks a document number as the platform does for its type', () => {
    const withNumber = (identificationType: string, identificationNumber: string) =>
      problems([kin({ identificationType, identificationNumber })]);
    expect(withNumber('NATIONAL_ID', '')).toEqual({
      'parties.0.identificationNumber': 'Enter the number.',
    });
    expect(withNumber('NATIONAL_ID', '12/345')).toEqual({
      'parties.0.identificationNumber': 'Use 4 to 30 letters and digits.',
    });
    expect(withNumber('BIRTH_CERTIFICATE', '12/345')).toEqual({});
    // Without a type the number is not shown, and not sent.
    expect(withNumber('', '12')).toEqual({});
  });

  it('stops at twenty people', () => {
    expect(problems(Array.from({ length: 20 }, () => kin()))).toEqual({});
    expect(problems(Array.from({ length: 21 }, () => kin()))).toEqual({
      parties: 'At most 20 people can be recorded.',
    });
  });
});

describe('what is opened and what is sent', () => {
  it('returns what it opened on, and a kind it has no section for', () => {
    const child = stored({
      kind: 'NOMINEE',
      contact: '+254700000102',
      allocationPercent: '40.00',
      dateOfBirth: '09-09-2015',
      guardianName: 'Otieno Sample',
      guardianContact: '+254700000102',
      identificationType: 'BIRTH_CERTIFICATE',
      identificationNumber: '123456',
    });
    const other = stored({ kind: 'A_NEW_KIND' });
    const values = relatedPartiesDefaults([stored(), child, other]);
    expect(values.parties).toHaveLength(2);
    expect(relatedPartiesWire(values, [stored(), child, other])).toEqual([
      { relation_kind: 'NEXT_OF_KIN', full_name: 'Otieno Sample', relationship: 'Spouse' },
      {
        relation_kind: 'NOMINEE',
        full_name: 'Otieno Sample',
        relationship: 'Spouse',
        contact: '+254700000102',
        allocation_percent: '40.00',
        date_of_birth: '09-09-2015',
        guardian_name: 'Otieno Sample',
        guardian_contact: '+254700000102',
        identification_type: 'BIRTH_CERTIFICATE',
        identification_number: '123456',
      },
      { relation_kind: 'A_NEW_KIND', full_name: 'Otieno Sample', relationship: 'Spouse' },
    ]);
  });

  it('leaves out a number without its type', () => {
    expect(relatedPartiesWire({ parties: [kin({ identificationNumber: '1234' })] }, [])).toEqual([
      { relation_kind: 'NEXT_OF_KIN', full_name: 'Otieno Sample', relationship: 'Spouse' },
    ]);
  });
});

describe('shareTotal', () => {
  it('adds what can be read, exactly', () => {
    expect(
      shareTotal([nominee({ share: '33.3' }), nominee({ share: 'x' }), nominee({ share: '0.03' })]),
    ).toBe('33.33');
    expect(shareTotal([kin()])).toBe('0.00');
  });
});

describe('kindState', () => {
  const half = stored({ kind: 'NOMINEE', allocationPercent: '50.00' });

  it('counts a kind once it has somebody, and nominees once their shares come to 100', () => {
    expect(kindState('NEXT_OF_KIN', [stored()])).toBe('added');
    expect(kindState('NOMINEE', [stored(), half, half])).toBe('added');
    expect(kindState('NOMINEE', [stored(), half])).toBe('to-finish');
    expect(kindState('BENEFICIARY', [stored(), half])).toBe('not-started');
    expect(kindState('NEXT_OF_KIN', null)).toBe('unknown');
  });
});

describe('noRoomFor', () => {
  const half = stored({ kind: 'NOMINEE', allocationPercent: '50.00' });

  it('refuses another nominee once the shares are given out, and anybody after twenty', () => {
    expect(noRoomFor('NOMINEE', [half])).toBeNull();
    expect(noRoomFor('NOMINEE', [half, half])).toMatch(/^The nominees' shares already come to 100/);
    expect(noRoomFor('BENEFICIARY', [half, half])).toBeNull();
    const twenty = Array.from({ length: 20 }, () => stored({ kind: 'GODPARENT' }));
    expect(noRoomFor('BENEFICIARY', twenty)).toMatch(/^At most 20 people can be recorded/);
  });
});

describe('kindAt', () => {
  it('finds a kind by its part of the address, and nothing else', () => {
    expect(kindAt('next-of-kin')).toBe('NEXT_OF_KIN');
    expect(kindAt('NOMINEE')).toBeUndefined();
  });
});
