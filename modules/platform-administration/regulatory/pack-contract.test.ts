import { describe, expect, it } from 'vitest';
import {
  regulatoryPackPageSchema,
  regulatoryPackSchema,
  regulatoryPackVersionDetailSchema,
  regulatoryPackVersionDiffSchema,
  regulatoryPackVersionPageSchema,
} from './pack-contract';

const PACK_ID = '18000000-0000-4000-8000-000000000004';
const VERSION_ID = '18100000-0000-4000-8000-000000000402';
const PERSON = '55555555-5555-4555-8555-555555555555';

const packWire = {
  id: PACK_ID,
  pack_code: 'KE-SASRA-NWDT',
  market_code: 'KE',
  regulator: 'SASRA',
  licence_class: 'NWDT',
  name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
  status: 'ACTIVE',
};

const versionWire = {
  id: VERSION_ID,
  pack_id: PACK_ID,
  version_number: 2,
  status: 'APPROVED',
  status_reason: null,
  effective_from: '01-01-2027',
  effective_to: null,
  change_summary: 'Weekend days and the capital amount',
  parameter_revision: 1,
  content_digest: 'abc123',
  proposed_by: PERSON,
  submitted_by: PERSON,
  submitted_at: '2026-12-01T09:30:00+00:00',
  approved_by: PERSON,
  approved_at: '2026-12-02T14:05:00+00:00',
};

describe('regulatory pack contract', () => {
  it('maps a pack to camelCase, with its regulator and licence class', () => {
    expect(regulatoryPackSchema.parse(packWire)).toEqual({
      id: PACK_ID,
      packCode: 'KE-SASRA-NWDT',
      marketCode: 'KE',
      regulator: 'SASRA',
      licenceClass: 'NWDT',
      name: 'Kenya specified non-deposit-taking Sacco societies (LN 82 of 2020)',
      status: 'ACTIVE',
    });
  });

  it('refuses a pack status the platform does not name, and a malformed id', () => {
    expect(regulatoryPackSchema.safeParse({ ...packWire, status: 'DRAFT' }).success).toBe(false);
    expect(regulatoryPackSchema.safeParse({ ...packWire, id: 'not-a-uuid' }).success).toBe(false);
  });

  it('reads a page of packs with its metadata', () => {
    const page = regulatoryPackPageSchema.parse({
      items: [packWire],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(page.items).toHaveLength(1);
    expect(page.page).toMatchObject({ totalItems: 1, totalPages: 1, hasNext: false });
  });

  it('maps a version with its open end and the instants it was submitted and approved', () => {
    const version = regulatoryPackVersionPageSchema.parse({
      items: [versionWire],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    }).items[0];

    expect(version).toMatchObject({
      id: VERSION_ID,
      packId: PACK_ID,
      versionNumber: 2,
      status: 'APPROVED',
      effectiveFrom: '01-01-2027',
      effectiveTo: null,
      submittedAt: '2026-12-01T09:30:00+00:00',
      approvedBy: PERSON,
    });
  });

  it('keeps a parameter value exactly as the platform wrote it, never through a number', () => {
    const detail = regulatoryPackVersionDetailSchema.parse({
      ...versionWire,
      parameters: [
        {
          parameter_key: 'min_liquidity_ratio_pct',
          value_type: 'PERCENT',
          value: '12.5000',
          source_citation: 'LN 82 of 2020, reg 11(1)(a)',
        },
        {
          parameter_key: 'min_core_capital_amount',
          value_type: 'MONEY',
          value: { amount: '12345678901234567890.5', currency: 'KES' },
          source_citation: 'LN 82 of 2020, reg 11(1)(b)',
        },
      ],
    });

    expect(detail.parameters[0]).toEqual({
      key: 'min_liquidity_ratio_pct',
      valueType: 'PERCENT',
      value: '12.5000',
      sourceCitation: 'LN 82 of 2020, reg 11(1)(a)',
    });
    expect(detail.parameters[1]?.value).toEqual({
      amount: '12345678901234567890.5',
      currency: 'KES',
    });
  });

  it('maps a first version diff with no baseline, and a change with both sides', () => {
    const first = regulatoryPackVersionDiffSchema.parse({
      version_id: VERSION_ID,
      against_version_id: null,
      differences: [
        {
          parameter_key: 'default_language',
          kind: 'ADDED',
          before: null,
          after: { value_type: 'LANGUAGE', value: 'en', source_citation: 'ADR 0060 W7' },
        },
      ],
    });
    expect(first.againstVersionId).toBeNull();
    expect(first.differences[0]).toEqual({
      key: 'default_language',
      kind: 'ADDED',
      before: null,
      after: { valueType: 'LANGUAGE', value: 'en', sourceCitation: 'ADR 0060 W7' },
    });

    const changed = regulatoryPackVersionDiffSchema.safeParse({
      version_id: VERSION_ID,
      against_version_id: PACK_ID,
      differences: [{ parameter_key: 'x', kind: 'MOVED', before: null, after: null }],
    });
    expect(changed.success).toBe(false);
  });
});
