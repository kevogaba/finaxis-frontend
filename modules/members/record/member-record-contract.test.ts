import { describe, expect, it } from 'vitest';
import {
  memberIdentifiersSchema,
  memberRecordSchema,
  memberRelatedPartiesSchema,
} from './member-record-contract';

const ID = '1e000000-0000-4000-8000-000000000001';
const BRANCH = '08000000-0000-4000-8000-000000000001';
const WIRE = {
  id: ID,
  member_number: 'GF-000001',
  member_type: 'INDIVIDUAL',
  status: 'ACTIVE',
  home_branch_id: BRANCH,
  home_branch_code: 'HO',
  home_branch_name: 'Head Office',
  display_name: 'Achieng Sample',
  preferred_language: 'sw',
  person: {
    first_name: 'Achieng',
    middle_name: null,
    last_name: 'Sample',
    date_of_birth: '14-02-1988',
    place_of_birth: null,
    occupation: null,
    gender: 'FEMALE',
    marital_status: null,
    nationality: 'KE',
  },
  addresses: [
    {
      address_type: 'POSTAL',
      line1: 'P.O. Box 100',
      line2: null,
      locality: 'Kisumu',
      region: null,
      postal_code: '40100',
      country_code: 'KE',
    },
  ],
  created_at: '2026-01-12T08:30:00Z',
  updated_at: '2026-02-03T11:05:00Z',
  created_by: '0a000000-0000-4000-8000-000000000001',
  submitted_by: null,
  submitted_at: null,
  decided_by: null,
  status_reason: null,
  pending_change_id: null,
  admitted_on: '14-01-2026',
  row_version: 3,
};

describe('memberRecordSchema', () => {
  it('reads a member in full', () => {
    expect(memberRecordSchema.parse(WIRE)).toEqual({
      id: ID,
      erasedAt: null,
      memberNumber: 'GF-000001',
      memberType: 'INDIVIDUAL',
      status: 'ACTIVE',
      homeBranchId: BRANCH,
      homeBranchName: 'Head Office',
      displayName: 'Achieng Sample',
      preferredLanguage: 'sw',
      person: {
        firstName: 'Achieng',
        middleName: null,
        lastName: 'Sample',
        dateOfBirth: '14-02-1988',
        placeOfBirth: null,
        occupation: null,
        gender: 'FEMALE',
        maritalStatus: null,
        nationality: 'KE',
      },
      addresses: [
        {
          type: 'POSTAL',
          line1: 'P.O. Box 100',
          line2: null,
          locality: 'Kisumu',
          region: null,
          postalCode: '40100',
          countryCode: 'KE',
        },
      ],
      createdAt: '2026-01-12T08:30:00Z',
      updatedAt: '2026-02-03T11:05:00Z',
      createdBy: '0a000000-0000-4000-8000-000000000001',
      submittedBy: null,
      submittedAt: null,
      statusReason: null,
      pendingChangeId: null,
      admittedOn: '14-01-2026',
      rowVersion: 3,
    });
  });

  it('reads a member who is not a person', () => {
    const group = memberRecordSchema.parse({ ...WIRE, member_type: 'GROUP', person: null });
    expect(group.person).toBeNull();
  });

  it('refuses a member without its addresses', () => {
    expect(memberRecordSchema.safeParse({ ...WIRE, addresses: undefined }).success).toBe(false);
  });
});

describe('memberIdentifiersSchema', () => {
  it('reads the set and whether it is masked', () => {
    expect(
      memberIdentifiersSchema.parse({
        member_id: ID,
        row_version: 3,
        masked: true,
        identifiers: [
          {
            id: ID,
            identifier_type: 'PASSPORT',
            value: '****2345',
            verification_status: 'UNVERIFIED',
            expires_on: '30-06-2031',
          },
        ],
      }),
    ).toEqual({
      memberId: ID,
      rowVersion: 3,
      masked: true,
      identifiers: [
        {
          id: ID,
          type: 'PASSPORT',
          value: '****2345',
          verificationStatus: 'UNVERIFIED',
          expiresOn: '30-06-2031',
        },
      ],
    });
  });
});

describe('memberRelatedPartiesSchema', () => {
  const party = {
    id: ID,
    relation_kind: 'NOMINEE',
    full_name: 'Adhiambo Sample',
    relationship: 'Daughter',
    contact: null,
    allocation_percent: '40.00',
    date_of_birth: '09-09-2015',
    guardian_name: 'Otieno Sample',
    guardian_contact: '***0102',
    identification_type: null,
    identification_number: null,
  };

  it('keeps a share as the platform’s decimal text', () => {
    const set = memberRelatedPartiesSchema.parse({
      member_id: ID,
      row_version: 3,
      masked: true,
      related_parties: [party],
    });
    expect(set.parties).toEqual([
      {
        id: ID,
        kind: 'NOMINEE',
        fullName: 'Adhiambo Sample',
        relationship: 'Daughter',
        contact: null,
        allocationPercent: '40.00',
        dateOfBirth: '09-09-2015',
        guardianName: 'Otieno Sample',
        guardianContact: '***0102',
        identificationType: null,
        identificationNumber: null,
      },
    ]);
  });

  it('refuses a share that is not a decimal', () => {
    expect(
      memberRelatedPartiesSchema.safeParse({
        member_id: ID,
        row_version: 3,
        masked: true,
        related_parties: [{ ...party, allocation_percent: 40 }],
      }).success,
    ).toBe(false);
  });
});
