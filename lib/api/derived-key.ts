import { createHash } from 'node:crypto';

/**
 * One write's `Idempotency-Key` for a submit that fans out to several writes: derived from the key
 * the form minted and the item, so a retry replays the writes that already landed (AGENTS.md).
 * Canonical lowercase hex with version 4 and variant 8: the backend refuses a non-canonical key
 * (400 INVALID_IDEMPOTENCY_KEY).
 */
export function derivedKey(formKey: string, item: string): string {
  const hex = createHash('sha256').update(`${formKey}:${item}`).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}
