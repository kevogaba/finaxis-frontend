import { describe, expect, it } from 'vitest';
import type { PackParameter } from './pack-contract';
import { PACK_VERSION_STATUS_LABELS, sortedPackParameters } from './pack-rules';

describe('PACK_VERSION_STATUS_LABELS', () => {
  it('names every version status, and a withdrawn version as withdrawn', () => {
    expect(Object.keys(PACK_VERSION_STATUS_LABELS).sort()).toEqual([
      'APPROVED',
      'CANCELLED',
      'DRAFT',
      'PENDING_APPROVAL',
      'REJECTED',
      'SUPERSEDED',
    ]);
    expect(PACK_VERSION_STATUS_LABELS.CANCELLED).toBe('Withdrawn');
    expect(PACK_VERSION_STATUS_LABELS.PENDING_APPROVAL).toBe('Awaiting approval');
  });
});

describe('sortedPackParameters', () => {
  it('lists the parameters in key order without changing the input', () => {
    const input: PackParameter[] = [
      { key: 'min_liquidity_ratio_pct', valueType: 'PERCENT', value: '10', sourceCitation: 'a' },
      { key: 'default_language', valueType: 'LANGUAGE', value: 'en', sourceCitation: 'b' },
    ];

    expect(sortedPackParameters(input).map((parameter) => parameter.key)).toEqual([
      'default_language',
      'min_liquidity_ratio_pct',
    ]);
    expect(input[0]?.key).toBe('min_liquidity_ratio_pct');
  });
});
