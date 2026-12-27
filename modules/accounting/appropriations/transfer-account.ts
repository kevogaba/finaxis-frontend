/** An account in the transfer picker. A draft may name one that is no longer offered. */
export interface TransferAccount {
  id: string;
  label: string;
  /** `unsuitable`: the platform would refuse it now. `unread`: its read failed. */
  state: 'available' | 'unsuitable' | 'unread';
}

/** The platform's limit on transfers beside the statutory reserve's own and the dividend. */
export const MAX_TRANSFERS = 20;
