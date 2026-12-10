import { describe, expect, it } from 'vitest';
import { globalUserDetailSchema, globalUserPageSchema } from './global-user-contract';

const ID = '17000000-0000-4000-8000-0000000000a7';
const ACME = '17000000-0000-4000-8000-0000000000ac';

const ACCOUNT = {
  id: ID,
  username: 'esi.mensah',
  email: 'esi.mensah@acme.example',
  display_name: 'Esi Mensah',
  user_status: 'ACTIVE',
  created_at: '2026-07-01T08:00:00Z',
  membership_count: 2,
};

const MEMBERSHIP = {
  membership_id: '20000000-0000-4000-8000-000000000001',
  organisation_id: ACME,
  tenant_code: 'acme',
  organisation_name: 'Acme SACCO',
  membership_status: 'ACTIVE',
  membership_type: 'STAFF',
  created_at: '2026-07-02T08:00:00Z',
};

describe('global user contract', () => {
  it('reads a directory page to camel case, with the membership count', () => {
    const page = {
      number: 0,
      size: 10,
      total_items: 1,
      total_pages: 1,
      has_next: false,
      has_previous: false,
    };

    expect(globalUserPageSchema.parse({ items: [ACCOUNT], page }).items).toEqual([
      {
        id: ID,
        username: 'esi.mensah',
        email: 'esi.mensah@acme.example',
        displayName: 'Esi Mensah',
        userStatus: 'ACTIVE',
        createdAt: '2026-07-01T08:00:00Z',
        membershipCount: 2,
      },
    ]);
  });

  it('reads the detail with its memberships, phone and last sign-in', () => {
    const detail = globalUserDetailSchema.parse({
      ...ACCOUNT,
      memberships: [MEMBERSHIP],
      phone_e164: '+254712000140',
      last_login_at: '2026-11-25T09:30:00Z',
    });

    expect(detail).toMatchObject({
      displayName: 'Esi Mensah',
      membershipCount: 2,
      phoneE164: '+254712000140',
      lastLoginAt: '2026-11-25T09:30:00Z',
      memberships: [
        {
          membershipId: MEMBERSHIP.membership_id,
          organisationId: ACME,
          tenantCode: 'acme',
          organisationName: 'Acme SACCO',
          status: 'ACTIVE',
          type: 'STAFF',
          createdAt: '2026-07-02T08:00:00Z',
        },
      ],
    });
  });

  it('reads a null, or an absent, phone and last sign-in as null, never undefined', () => {
    for (const extra of [{ phone_e164: null, last_login_at: null }, {}]) {
      const detail = globalUserDetailSchema.parse({ ...ACCOUNT, memberships: [], ...extra });
      expect(detail.phoneE164).toBeNull();
      expect(detail.lastLoginAt).toBeNull();
    }
  });

  it('refuses an account with no memberships list or an unknown membership status', () => {
    expect(globalUserDetailSchema.safeParse(ACCOUNT).success).toBe(false);
    expect(
      globalUserDetailSchema.safeParse({
        ...ACCOUNT,
        memberships: [{ ...MEMBERSHIP, membership_status: 'GONE' }],
      }).success,
    ).toBe(false);
  });
});
