import { describe, expect, it } from 'vitest';
import { DATA_KEY_REASON_MAX, dataKeyReasonSchema } from './data-key-form-rules';

describe('dataKeyReasonSchema', () => {
  it('accepts a reason of 1 to 500 UTF-16 units that is not only whitespace, and trims it', () => {
    expect(dataKeyReasonSchema.parse('  Quarterly rotation  ')).toBe('Quarterly rotation');
    expect(dataKeyReasonSchema.parse('x')).toBe('x');
    expect(dataKeyReasonSchema.parse('x'.repeat(DATA_KEY_REASON_MAX))).toHaveLength(500);
  });

  it('refuses a blank reason and one over 500 UTF-16 units, counting the platform DTO', () => {
    expect(dataKeyReasonSchema.safeParse('   ').success).toBe(false);
    expect(dataKeyReasonSchema.safeParse('').success).toBe(false);
    expect(dataKeyReasonSchema.safeParse('x'.repeat(501)).success).toBe(false);
    // 300 emoji are 300 code points but 600 UTF-16 units: over the platform's UTF-16 bound.
    expect(dataKeyReasonSchema.safeParse('😀'.repeat(300)).success).toBe(false);
    expect(dataKeyReasonSchema.safeParse('😀'.repeat(250)).success).toBe(true);
  });
});
