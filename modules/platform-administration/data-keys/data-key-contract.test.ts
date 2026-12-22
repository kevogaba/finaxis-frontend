import { describe, expect, it } from 'vitest';
import { dataKeyPageSchema, dataKeyRotationSchema } from './data-key-contract';

const wire = {
  version: 2,
  status: 'ACTIVE',
  algorithm: 'AES-256-GCM',
  kek_reference: 'config:local1',
  activated_at: '2026-12-22T09:00:00.000Z',
  retired_at: null,
  destroyed_at: null,
  ciphertext_count: 0,
};

describe('dataKeyPageSchema', () => {
  it('reads snake_case versions into camelCase, and carries no key material', () => {
    const page = dataKeyPageSchema.parse({
      items: [wire],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(page.items[0]).toEqual({
      version: 2,
      status: 'ACTIVE',
      algorithm: 'AES-256-GCM',
      kekReference: 'config:local1',
      activatedAt: '2026-12-22T09:00:00.000Z',
      retiredAt: null,
      destroyedAt: null,
      ciphertextCount: 0,
    });
    expect(Object.keys(page.items[0] ?? {})).not.toContain('wrapped_key');
  });

  it('refuses an unknown status', () => {
    const parsed = dataKeyPageSchema.safeParse({
      items: [{ ...wire, status: 'WRAPPED' }],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(parsed.success).toBe(false);
  });
});

describe('dataKeyPageSchema wrapped key material', () => {
  it('strips a wrapped_key the wire carries, so no output holds it', () => {
    const page = dataKeyPageSchema.parse({
      items: [{ ...wire, wrapped_key: 'WRAPPED-SECRET-BYTES' }],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(JSON.stringify(page)).not.toContain('WRAPPED-SECRET-BYTES');
    expect(Object.keys(page.items[0] ?? {})).not.toContain('wrapped_key');
  });
});

describe('dataKeyRotationSchema', () => {
  it('reads the new and the retired version', () => {
    expect(dataKeyRotationSchema.parse({ version: 3, previous_version: 2 })).toEqual({
      version: 3,
      previousVersion: 2,
    });
  });
});
