import { describe, expect, it } from 'vitest';
import type { DataKeyVersion } from './data-key-contract';
import {
  activeVersionOf,
  canRotateDataKey,
  emptyKeyCopy,
  NO_ACTIVE_KEY_NOTE,
  NOT_ELIGIBLE_NOTE,
  rotateOffer,
  rotationNotice,
} from './data-key-rules';

const version = (overrides: Partial<DataKeyVersion>): DataKeyVersion => ({
  version: 1,
  status: 'ACTIVE',
  algorithm: 'AES-256-GCM',
  kekReference: 'config:local1',
  activatedAt: '2026-07-01T08:00:00.000Z',
  retiredAt: null,
  destroyedAt: null,
  ciphertextCount: 0,
  ...overrides,
});

const ROTATE = ['tenant_data_key.rotate', 'tenant_data_key.view'];

describe('canRotateDataKey', () => {
  it('needs the rotate code and its view, both held tenant-wide', () => {
    expect(canRotateDataKey({ permissions: ROTATE, tenantPermissions: ROTATE })).toBe(true);
    // A branch-only grant does not count: the platform checks this route tenant-wide.
    expect(canRotateDataKey({ permissions: ROTATE })).toBe(false);
    expect(
      canRotateDataKey({ permissions: ROTATE, tenantPermissions: ['tenant_data_key.rotate'] }),
    ).toBe(false);
  });
});

describe('activeVersionOf', () => {
  it('finds the ACTIVE version, or none when every version is retired', () => {
    const active = version({ version: 2 });
    expect(activeVersionOf([active, version({ version: 1, status: 'DECRYPT_ONLY' })])).toBe(active);
    expect(activeVersionOf([version({ status: 'DECRYPT_ONLY' })])).toBeNull();
    expect(activeVersionOf([])).toBeNull();
  });
});

describe('rotateOffer', () => {
  it('offers rotation for an eligible institution with an active version', () => {
    expect(rotateOffer('ACTIVE', [version({})])).toEqual({ enabled: true, reason: null });
    expect(rotateOffer('SUSPENDED', [version({})]).enabled).toBe(true);
  });

  it('says why an institution that holds no live data cannot rotate, before it looks for a key', () => {
    expect(rotateOffer('DRAFT', [])).toEqual({ enabled: false, reason: NOT_ELIGIBLE_NOTE });
    expect(rotateOffer('PENDING_APPROVAL', [version({})])).toEqual({
      enabled: false,
      reason: NOT_ELIGIBLE_NOTE,
    });
  });

  it('says why an eligible institution with no active version cannot rotate', () => {
    expect(rotateOffer('ACTIVE', [])).toEqual({ enabled: false, reason: NO_ACTIVE_KEY_NOTE });
  });
});

describe('rotationNotice', () => {
  const at = (query: string) => new URLSearchParams(query);

  it('names a rotation that is the active version now', () => {
    expect(rotationNotice(at('rotated=2&previous=1'), 2)).toBe(
      'Key rotated. Version 2 is now active, and version 1 only decrypts.',
    );
  });

  it('shows nothing for a stale URL, whose new version is no longer the active one', () => {
    expect(rotationNotice(at('rotated=2&previous=1'), 3)).toBeNull();
    expect(rotationNotice(at('rotated=2&previous=1'), null)).toBeNull();
  });

  it('shows nothing for a crafted URL: a version that is not the active one', () => {
    expect(rotationNotice(at('rotated=9&previous=8'), 2)).toBeNull();
    expect(rotationNotice(at('rotated=1&previous=2'), 1)).toBeNull();
  });

  it('accepts only positive integers', () => {
    for (const query of [
      'rotated=0&previous=-1',
      'rotated=2.0&previous=1',
      'rotated=2e0&previous=1',
      'rotated=%202&previous=1',
      'rotated=2&previous=',
      'rotated=&previous=1',
      'rotated=2',
      'previous=1',
    ]) {
      expect(rotationNotice(at(query), 2), query).toBeNull();
    }
  });
});

describe('emptyKeyCopy', () => {
  it('says the key is created in the background for an eligible status, without "yet"', () => {
    const copy = emptyKeyCopy('ACTIVE');
    expect(copy.description).toContain('created automatically in the background');
    expect(copy.description).toContain('up to an hour');
    expect(`${copy.title} ${copy.description}`).not.toMatch(/yet/i);
  });

  it('says a status with no live data holds no key, without "yet"', () => {
    const copy = emptyKeyCopy('DRAFT');
    expect(copy.description).toBe('The institution holds no live data, so it has no data key.');
    expect(`${copy.title} ${copy.description}`).not.toMatch(/yet/i);
  });
});
