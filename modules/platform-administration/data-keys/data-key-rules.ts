import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import type { DataKeyStatus, DataKeyVersion, KekRewrapOutcome } from './data-key-contract';

export const DATA_KEY_STATUS_LABELS: Readonly<Record<DataKeyStatus, string>> = {
  ACTIVE: 'Active',
  DECRYPT_ONLY: 'Decrypt only',
  DESTROYED: 'Destroyed',
};

/**
 * The institution statuses whose key may rotate (the platform's ELIGIBLE_STATUSES, #505 decision J).
 * A draft, a pending institution or a retired one holds no live data, so its key cannot change.
 */
export const ROTATABLE_STATUSES: readonly string[] = [
  'PROVISIONING',
  'ACTIVE',
  'SUSPENDED',
  'DEPROVISIONING',
];

/** Every key action needs the rotate code and its view, held tenant-wide on the platform. */
export function canRotateDataKey(holder: PermissionHolder): boolean {
  return canAllTenantWide(holder, withViews(['tenant_data_key.rotate']));
}

/** The version rotation retires: the one whose status is ACTIVE, if any. */
export function activeVersionOf(versions: readonly DataKeyVersion[]): DataKeyVersion | null {
  return versions.find((version) => version.status === 'ACTIVE') ?? null;
}

/**
 * The version a rotation would retire, or null when the institution cannot rotate: its status
 * holds no live data (the platform refuses it before it looks for a key), or no version is active.
 */
export function rotatableVersion(
  status: string,
  versions: readonly DataKeyVersion[],
): DataKeyVersion | null {
  return ROTATABLE_STATUSES.includes(status) ? activeVersionOf(versions) : null;
}

const POSITIVE_INTEGER = /^[1-9]\d*$/;

/**
 * The success notice a rotation's redirect carries. It is shown only when the URL names two positive
 * integers, the previous one below the new one, and the new one is the version active now (read from
 * the newest row). A stale or hand-written URL shows nothing.
 */
export function rotationNotice(
  params: URLSearchParams,
  activeVersion: number | null,
): string | null {
  const rotated = params.get('rotated');
  const previous = params.get('previous');
  if (rotated === null || previous === null) return null;
  if (!POSITIVE_INTEGER.test(rotated) || !POSITIVE_INTEGER.test(previous)) return null;
  const version = Number(rotated);
  if (Number(previous) >= version || activeVersion !== version) return null;
  return `Key rotated. Version ${version} is now active, and version ${previous} only decrypts.`;
}

/**
 * The empty list's copy. A status that holds data gets a key automatically, in the background; any
 * other status holds no key at all. Neither says "yet".
 */
export function emptyKeyCopy(status: string): { title: string; description: string } {
  if (ROTATABLE_STATUSES.includes(status)) {
    return {
      title: 'No data key',
      description:
        'The key is created automatically in the background. This can take up to an hour.',
    };
  }
  return {
    title: 'No data key',
    description: 'The institution holds no live data, so it has no data key.',
  };
}

/** Whether a version can be destroyed: it is retired, and nothing is still encrypted under it. */
export function canDestroyVersion(version: DataKeyVersion): boolean {
  return version.status === 'DECRYPT_ONLY' && version.ciphertextCount === 0;
}

const CURRENT_KEY = 'the current key-encryption key';

/** What a re-wrap batch did, and whether any key is left for another. */
export function rewrapNotice({ rewrapped, remaining }: KekRewrapOutcome): {
  done: boolean;
  message: string;
} {
  const count = (value: number) => value.toLocaleString('en-GB');
  const moved = `${count(rewrapped)} ${rewrapped === 1 ? 'key' : 'keys'} re-wrapped.`;
  if (remaining > 0) {
    const use = remaining === 1 ? 'uses' : 'use';
    return {
      done: false,
      message: `${moved} ${count(remaining)} still ${use} an earlier key-encryption key.`,
    };
  }
  return {
    done: true,
    message:
      rewrapped === 0
        ? `Nothing to re-wrap. Every key already uses ${CURRENT_KEY}.`
        : `${moved} Every key now uses ${CURRENT_KEY}.`,
  };
}
