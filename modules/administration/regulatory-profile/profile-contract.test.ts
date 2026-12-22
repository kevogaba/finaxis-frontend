import { describe, expect, it } from 'vitest';
import { regulatoryProfileSchema } from './profile-contract';

const VERSION_ID = '0195f2a0-5555-7000-8000-000000000005';

function wire(overrides: Record<string, unknown> = {}) {
  return {
    organisation_id: '22222222-2222-2222-2222-222222222222',
    business_date: '15-03-2027',
    market_code: 'KE',
    pack: {
      code: 'KE-SASRA-NWDT',
      name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
      regulator: 'SASRA',
      licence_class: 'NWDT',
    },
    version: {
      id: VERSION_ID,
      version_number: 2,
      effective_from: '01-01-2027',
      effective_to: null,
    },
    supported_languages: ['en'],
    default_language: 'en',
    parameters: [
      {
        parameter_key: 'default_language',
        value_type: 'LANGUAGE',
        value: 'en',
        source_citation: 'ADR 0060 W7',
      },
    ],
    ...overrides,
  };
}

describe('regulatory profile contract', () => {
  it('maps the snake_case profile to camelCase, with an open version and the parameters as given', () => {
    const profile = regulatoryProfileSchema.parse(wire());

    expect(profile).toEqual({
      organisationId: '22222222-2222-2222-2222-222222222222',
      businessDate: '15-03-2027',
      marketCode: 'KE',
      pack: {
        code: 'KE-SASRA-NWDT',
        name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
        regulator: 'SASRA',
        licenceClass: 'NWDT',
      },
      version: {
        id: VERSION_ID,
        versionNumber: 2,
        effectiveFrom: '01-01-2027',
        effectiveTo: null,
      },
      supportedLanguages: ['en'],
      defaultLanguage: 'en',
      parameters: [
        {
          key: 'default_language',
          valueType: 'LANGUAGE',
          value: 'en',
          sourceCitation: 'ADR 0060 W7',
        },
      ],
    });
  });

  it('keeps a closed version end date and any parameter value shape the platform stores', () => {
    const profile = regulatoryProfileSchema.parse(
      wire({
        version: {
          id: VERSION_ID,
          version_number: 1,
          effective_from: '01-01-2026',
          effective_to: '31-12-2026',
        },
        parameters: [
          {
            parameter_key: 'min_core_capital_amount',
            value_type: 'MONEY',
            value: { amount: '5000000', currency: 'KES' },
            source_citation: 'LN 82 of 2020, reg 11(1)(a)',
          },
        ],
      }),
    );

    expect(profile.version.effectiveTo).toBe('31-12-2026');
    expect(profile.parameters[0]?.value).toEqual({ amount: '5000000', currency: 'KES' });
  });

  it('refuses a business date that is not dd-MM-yyyy, an unknown shape and a malformed id', () => {
    expect(regulatoryProfileSchema.safeParse(wire({ business_date: '2027-03-15' })).success).toBe(
      false,
    );
    expect(
      regulatoryProfileSchema.safeParse(
        wire({
          version: {
            id: 'not-a-uuid',
            version_number: 1,
            effective_from: '01-01-2026',
            effective_to: null,
          },
        }),
      ).success,
    ).toBe(false);
    expect(regulatoryProfileSchema.safeParse(wire({ pack: undefined })).success).toBe(false);
  });
});
