import { describe, expect, it } from 'vitest';
import type { DraftSection } from './application-rules';
import { nextDraftSection, sectionAction } from './application-rules';
import type { Readiness } from './readiness-contract';
import { inTheWay, needsText, unknownReasons, withReadiness } from './readiness-rules';

const requirement = (code: string, section: string, item: string | null = null) =>
  ({ code: `member.${code}`, section, item }) as Readiness['requirements'][number];
const readiness = (over: Partial<Readiness> = {}): Readiness => ({
  requirements: [],
  warnings: [],
  blockedBy: [],
  ...over,
});
const section = (
  id: DraftSection['id'],
  state: DraftSection['state'],
  over: Partial<DraftSection> = {},
): DraftSection => ({ id, label: id, state, href: `/x/${id}`, ...over });

const SECTIONS = [
  section('name', 'added'),
  section('personal', 'added'),
  section('addresses', 'not-started'),
  section('identity', 'added'),
  section('nominees', 'to-finish', { optional: true }),
  section('documents', 'not-started', { optional: true }),
];
const CONSENT = { href: '/x/consents/new' };
const byId = (sections: readonly DraftSection[], id: DraftSection['id']) =>
  sections.find((each) => each.id === id);

describe('needsText', () => {
  it('names what is missing in one sentence', () => {
    expect(
      needsText([
        requirement('date_of_birth_required', 'PERSONAL_DETAILS'),
        requirement('gender_required', 'PERSONAL_DETAILS'),
        requirement('occupation_required', 'PERSONAL_DETAILS'),
      ]),
    ).toBe('Needs a date of birth, a gender and an occupation.');
    expect(needsText([])).toBeUndefined();
  });

  it('names the documents and numbers the platform names', () => {
    expect(
      needsText([
        requirement('identity_identifier_required', 'IDENTIFIERS', 'NATIONAL_ID|PASSPORT'),
      ]),
    ).toBe('Needs a national ID or a passport.');
    expect(
      needsText([
        requirement('document_required', 'DOCUMENTS', 'PHOTO'),
        requirement('document_required', 'DOCUMENTS', 'ID_SCAN'),
        requirement('payment_proof_required', 'DOCUMENTS'),
      ]),
    ).toBe('Needs a photo, an identity document and proof that the entrance fee was paid.');
    expect(
      needsText([requirement('entity_identifiers_missing', 'IDENTIFIERS', 'REGISTRATION_NUMBER')]),
    ).toBe('Needs a registration number.');
  });

  it('says what is wrong after what is missing', () => {
    expect(
      needsText([
        requirement('identifier_expired', 'IDENTIFIERS', 'NATIONAL_ID'),
        requirement('tax_identifier_required', 'IDENTIFIERS'),
      ]),
    ).toBe('Needs a tax number. The national ID has expired.');
  });

  it('never shows a code it has no words for', () => {
    expect(needsText([requirement('something_new', 'DOCUMENTS', 'NEW_FORM')])).toBe(
      'Something here is still needed.',
    );
    expect(needsText([requirement('document_required', 'DOCUMENTS', 'ADMISSION_PERMISSION')])).toBe(
      'Needs the permission to join.',
    );
    expect(needsText([requirement('document_required', 'DOCUMENTS', 'NEW_FORM')])).toBe(
      'Needs new form.',
    );
  });
});

describe('withReadiness', () => {
  const requirements = [
    requirement('gender_required', 'PERSONAL_DETAILS'),
    requirement('address_required', 'ADDRESS'),
    requirement('allocation_incomplete', 'RELATED_PARTIES'),
    requirement('document_required', 'DOCUMENTS', 'PHOTO'),
    requirement('consent_required', 'CONSENT'),
  ];

  it('puts each requirement on the section where it is put right', () => {
    const sections = withReadiness(SECTIONS, readiness({ requirements }), CONSENT);
    expect(byId(sections, 'personal')).toMatchObject({
      state: 'to-finish',
      needs: 'Needs a gender.',
    });
    expect(byId(sections, 'addresses')).toMatchObject({
      state: 'not-started',
      needs: 'Needs a physical address.',
    });
    expect(byId(sections, 'nominees')?.needs).toBe("The nominees' shares have to come to 100.00%.");
    expect(byId(sections, 'documents')).toMatchObject({ needs: 'Needs a photo.' });
    expect(byId(sections, 'documents')?.optional).toBeUndefined();
    expect(byId(sections, 'consent')).toMatchObject({
      state: 'not-started',
      href: '/x/consents/new',
    });
  });

  it('leads to the first section with something missing, addresses and documents included', () => {
    const next = (missing: typeof requirements) =>
      nextDraftSection(withReadiness(SECTIONS, readiness({ requirements: missing }), CONSENT));
    expect(next(requirements)?.id).toBe('personal');
    expect(next(requirements.slice(1))?.id).toBe('addresses');
    expect(next(requirements.slice(3))?.id).toBe('documents');
    const consent = next(requirements.slice(4));
    expect(consent && sectionAction(consent).full).toBe('Record consent');
    expect(next([])).toBeNull();
  });

  it('skips a consent this person can’t record', () => {
    const sections = withReadiness(SECTIONS, readiness({ requirements: requirements.slice(4) }), {
      href: null,
    });
    expect(byId(sections, 'consent')).toMatchObject({ state: 'not-started', href: null });
    expect(nextDraftSection(sections)).toBeNull();
  });

  it('calls a section nobody asks for optional, unless something could not be checked', () => {
    const optional = (blockedBy: string[], id: DraftSection['id']) =>
      byId(withReadiness(SECTIONS, readiness({ blockedBy }), CONSENT), id)?.optional;
    expect(optional([], 'addresses')).toBe(true);
    expect(optional([], 'documents')).toBe(true);
    expect(optional(['regulatory.parameter_missing'], 'documents')).toBeUndefined();
    expect(optional(['regulatory.parameter_missing'], 'addresses')).toBe(true);
  });

  it('claims nothing where no business date could be read', () => {
    const sections = withReadiness(
      SECTIONS,
      readiness({ blockedBy: ['member.business_date_missing'] }),
      CONSENT,
    );
    expect(byId(sections, 'consent')?.state).toBe('unknown');
    expect(byId(sections, 'addresses')?.optional).toBeUndefined();
  });

  it('warns without holding the application up', () => {
    const sections = withReadiness(
      [...SECTIONS, section('signatories', 'added')],
      readiness({ warnings: ['NO_PHONE', 'SIGNATORY_NOT_COUNTING', 'SOMETHING_NEW'] }),
      CONSENT,
    );
    expect(byId(sections, 'identity')?.note).toBe('No phone number, so they get no text messages.');
    expect(byId(sections, 'signatories')?.note).toMatch(/can’t sign now/);
    expect(nextDraftSection(sections)).toBeNull();
  });
});

describe('unknownReasons', () => {
  it('says why the list may be short, once for each reason', () => {
    expect(unknownReasons([])).toBeNull();
    expect(unknownReasons(['regulatory.parameter_missing', 'member.bylaw_version_missing'])).toBe(
      "the regulatory pack doesn't say which identity details and documents a member needs and no by-laws are in force",
    );
    expect(unknownReasons(['a.b', 'c.d'])).toBe("the institution's set-up isn't finished");
  });
});

describe('inTheWay', () => {
  it('says nothing when nothing stops a change or a review', () => {
    expect(inTheWay({ requirements: [], blockedBy: [] })).toBeNull();
  });

  it('says what is missing, what has to change first, and what could not be checked', () => {
    expect(
      inTheWay({
        requirements: [
          { code: 'member.document_required', section: 'DOCUMENTS', item: 'SIGNED_FORM' },
          { code: 'member.document_required', section: 'DOCUMENTS', item: 'MANDATE' },
        ],
        blockedBy: ['member.change_stale', 'member.business_date_missing'],
      }),
    ).toBe(
      'Needs a signed form and a signing mandate. The member’s record changed after this was proposed. It can’t be checked: there is no business date.',
    );
  });

  it('still says something for a code it does not know', () => {
    expect(inTheWay({ requirements: [], blockedBy: ['member.something_new'] })).toBe(
      'Something else about the member has to be put right.',
    );
  });
});
