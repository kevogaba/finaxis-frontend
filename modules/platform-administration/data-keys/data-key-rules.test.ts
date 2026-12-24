import { describe, expect, it } from 'vitest';
import type { DataKeyVersion } from './data-key-contract';
import {
  activeVersionOf,
  canDestroyVersion,
  canRotateDataKey,
  emptyKeyCopy,
  rewrapNotice,
  rotatableVersion,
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

describe('rotatableVersion', () => {
  it('is the active version of an eligible institution', () => {
    const active = version({});
    expect(rotatableVersion('ACTIVE', [active])).toBe(active);
    expect(rotatableVersion('SUSPENDED', [active])).toBe(active);
  });

  it('is none for an institution that holds no live data, or that has no active version', () => {
    expect(rotatableVersion('DRAFT', [])).toBeNull();
    expect(rotatableVersion('PENDING_APPROVAL', [version({})])).toBeNull();
    expect(rotatableVersion('ACTIVE', [])).toBeNull();
    expect(rotatableVersion('ACTIVE', [version({ status: 'DECRYPT_ONLY' })])).toBeNull();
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

describe('canDestroyVersion', () => {
  it.each([
    ['DECRYPT_ONLY', 0, true],
    ['DECRYPT_ONLY', 1, false],
    ['ACTIVE', 0, false],
    ['DESTROYED', 0, false],
  ] as const)('%s with %i items: %s', (status, count, expected) => {
    expect(canDestroyVersion(version({ status, ciphertextCount: count }))).toBe(expected);
  });
});

describe('rewrapNotice', () => {
  it.each([
    [500, 1704, false, '500 keys re-wrapped. 1,704 still use an earlier key-encryption key.'],
    [1, 1, false, '1 key re-wrapped. 1 still uses an earlier key-encryption key.'],
    [12, 0, true, '12 keys re-wrapped. Every key now uses the current key-encryption key.'],
    [0, 0, true, 'Nothing to re-wrap. Every key already uses the current key-encryption key.'],
  ])('%i re-wrapped, %i left', (rewrapped, remaining, done, message) => {
    expect(rewrapNotice({ rewrapped, remaining })).toEqual({ done, message });
  });
});
