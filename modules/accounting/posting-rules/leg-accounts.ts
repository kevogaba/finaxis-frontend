import type { GlAccount } from '../chart/chart-contract';

/** What the leg form needs of an account. */
export interface LegAccount {
  id: string;
  code: string;
  name: string;
  currencyCode: string;
  isMonetary: boolean;
  isControlAccount: boolean;
  designation: string | null;
  /** Active and postable. */
  usable: boolean;
}

/** Accounts only the ledger itself posts to; the platform refuses a rule that names one. */
const RESERVED: readonly string[] = [
  'FX_REVALUATION',
  'FX_REALISED',
  'RETAINED_EARNINGS',
  'STATUTORY_RESERVE',
  'INTER_BRANCH',
];

export function toLegAccount(account: GlAccount): LegAccount {
  return {
    id: account.id,
    code: account.code,
    name: account.name,
    currencyCode: account.currencyCode,
    isMonetary: account.isMonetary,
    isControlAccount: account.isControlAccount,
    designation: account.designation,
    usable: account.status === 'ACTIVE' && account.usage === 'POSTABLE',
  };
}

/** Whether a leg can post to the account. The rounding leg takes the FX rounding account only. */
export function canHoldLeg(account: LegAccount, kind: 'AMOUNT' | 'ROUNDING'): boolean {
  if (!account.usable) return false;
  return kind === 'ROUNDING'
    ? account.designation === 'FX_ROUNDING'
    : account.designation === null || !RESERVED.includes(account.designation);
}

export const legAccountLabel = (account: Pick<LegAccount, 'code' | 'name' | 'currencyCode'>) =>
  `${account.code} · ${account.name} (${account.currencyCode})`;
