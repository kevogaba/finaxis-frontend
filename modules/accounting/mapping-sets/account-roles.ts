import type { GlAccount } from '../chart/chart-contract';

/** What a posting rule may ask a mapping set for. No route lists them (AG-53), so the table is kept
 * here, in the platform's own order (`domain/AccountRole.kt`). */
export interface AccountRole {
  readonly value: string;
  readonly label: string;
  /** What belongs in the account, in one line: the picker's help. */
  readonly help: string;
  readonly classes: readonly string[];
  /** Whether the platform lets a control account hold this role. */
  readonly control: boolean;
  /** The designation the account must hold; most roles take only an account without one. */
  readonly designation?: string;
  /** A designation an account of this role may hold, or hold none. */
  readonly alsoDesignated?: string;
}

export const ACCOUNT_ROLES = [
  {
    value: 'CASH',
    label: 'Cash',
    help: 'Notes and coin held in a till or vault.',
    classes: ['ASSET'],
    control: false,
  },
  {
    value: 'SETTLEMENT',
    label: 'Settlement',
    help: 'The bank, mobile money or switch balance a payment settles through.',
    classes: ['ASSET', 'LIABILITY'],
    control: false,
  },
  {
    value: 'PRINCIPAL',
    label: 'Loan principal',
    help: 'Principal that borrowers owe.',
    classes: ['ASSET'],
    control: true,
  },
  {
    value: 'INTEREST_RECEIVABLE',
    label: 'Interest receivable',
    help: 'Interest earned on loans and not yet received.',
    classes: ['ASSET'],
    control: true,
  },
  {
    value: 'INTEREST_INCOME',
    label: 'Interest income',
    help: 'Interest earned.',
    classes: ['INCOME'],
    control: false,
  },
  {
    value: 'INTEREST_IN_SUSPENSE',
    label: 'Interest in suspense',
    help: 'Interest accrued but not counted as income, for example on a non-performing loan.',
    classes: ['ASSET', 'LIABILITY'],
    control: false,
  },
  {
    value: 'FEES',
    label: 'Fee income',
    help: 'Fees and commission earned.',
    classes: ['INCOME'],
    control: false,
  },
  {
    value: 'FEES_RECEIVABLE',
    label: 'Fees receivable',
    help: 'Fees charged and not yet received.',
    classes: ['ASSET'],
    control: true,
  },
  {
    value: 'PENALTY_INCOME',
    label: 'Penalty income',
    help: 'Penalties charged for late payment.',
    classes: ['INCOME'],
    control: false,
  },
  {
    value: 'MEMBER_DEPOSITS',
    label: 'Member deposits',
    help: 'Member deposits (BOSA), which are never taken out while the member stays.',
    classes: ['LIABILITY'],
    control: true,
  },
  {
    value: 'SAVINGS_DEPOSITS',
    label: 'Savings',
    help: 'Savings (FOSA) that members can take out, fixed and call deposits too.',
    classes: ['LIABILITY'],
    control: true,
  },
  {
    value: 'SHARE_CAPITAL',
    label: 'Share capital',
    help: "Members' share capital. Use a liability account when the shares can be redeemed.",
    classes: ['EQUITY', 'LIABILITY'],
    control: true,
  },
  {
    value: 'INTEREST_EXPENSE',
    label: 'Interest expense',
    help: 'The cost of interest on deposits.',
    classes: ['EXPENSE'],
    control: false,
  },
  {
    value: 'INTEREST_PAYABLE',
    label: 'Interest payable',
    help: 'Interest owed to depositors and not yet paid.',
    classes: ['LIABILITY'],
    control: true,
  },
  {
    value: 'TAX_PAYABLE',
    label: 'Tax payable',
    help: 'Tax withheld or charged, and owed to the tax authority.',
    classes: ['LIABILITY'],
    control: false,
  },
  {
    value: 'LOSS_ALLOWANCE',
    label: 'Loss allowance',
    help: 'The allowance for expected credit losses.',
    classes: ['ASSET', 'LIABILITY'],
    control: false,
  },
  {
    value: 'IMPAIRMENT_EXPENSE',
    label: 'Impairment expense',
    help: 'Charges to the loss allowance, and releases from it.',
    classes: ['EXPENSE'],
    control: false,
  },
  {
    value: 'RECOVERY_INCOME',
    label: 'Recovery income',
    help: 'Money recovered on balances already written off.',
    classes: ['INCOME'],
    control: false,
  },
  {
    value: 'CLEARING',
    label: 'Clearing',
    help: 'Items in transit between two steps of one process. For receipts, use the account designated Receipts clearing.',
    classes: ['ASSET', 'LIABILITY'],
    control: false,
    alsoDesignated: 'RECEIPTS_CLEARING',
  },
  {
    value: 'DIVIDEND_RESERVE',
    label: 'Dividend reserve',
    help: 'Surplus set aside for dividends when the year was appropriated.',
    classes: ['EQUITY'],
    control: false,
  },
  {
    value: 'DEPOSIT_INTEREST_RESERVE',
    label: 'Deposit interest reserve',
    help: 'Surplus set aside for the yearly interest on member deposits.',
    classes: ['EQUITY'],
    control: false,
  },
  {
    value: 'UNCLAIMED_RESERVE',
    label: 'Unclaimed savings reserve',
    help: 'Savings nobody claimed, which the law lets the institution keep.',
    classes: ['EQUITY'],
    control: false,
  },
  {
    value: 'MEMBER_PAYABLE',
    label: 'Member payable',
    help: 'What you owe a member until it is paid out, such as a refund or a dividend after tax.',
    classes: ['LIABILITY'],
    control: true,
  },
  {
    value: 'PAYOUTS_CLEARING',
    label: 'Payouts clearing',
    help: 'Money owed to members on its way out. Takes the account designated Payouts clearing.',
    classes: ['ASSET', 'LIABILITY'],
    control: false,
    designation: 'PAYOUTS_CLEARING',
  },
  {
    value: 'CASH_OVER_SHORT',
    label: 'Cash over and short',
    help: 'What a till counts too much or too little. Takes the account designated Cash over and short.',
    classes: ['INCOME', 'EXPENSE'],
    control: false,
    designation: 'CASH_OVER_SHORT',
  },
  {
    value: 'TRANSIT',
    label: 'Money in transit',
    help: 'Money on its way between a vault, a bank account and a float.',
    classes: ['ASSET'],
    control: false,
  },
  {
    value: 'SUSPENSE',
    label: 'Suspense',
    help: 'Money received whose owner is not known yet.',
    classes: ['LIABILITY'],
    control: true,
  },
  {
    value: 'INSURANCE_PAYABLE',
    label: 'Insurance premiums payable',
    help: 'Premiums taken from members for an insurer, until they are paid over.',
    classes: ['LIABILITY'],
    control: false,
  },
] as const satisfies readonly AccountRole[];

export type AccountRoleCode = (typeof ACCOUNT_ROLES)[number]['value'];

const ROLES: readonly AccountRole[] = ACCOUNT_ROLES;

/** The role's name; a role the platform adds later reads as `Unknown (VALUE)`. */
export function roleLabel(value: string): string {
  return ROLES.find((role) => role.value === value)?.label ?? `Unknown (${value})`;
}

/** What a picker needs of an account to say which roles it can hold. */
export interface MappableAccount {
  id: string;
  code: string;
  name: string;
  currencyCode: string;
  accountClass: string;
  isControlAccount: boolean;
  designation: string | null;
  /** Active and postable: the part of the rule no role changes. */
  usable: boolean;
}

export function toMappableAccount(account: GlAccount): MappableAccount {
  return {
    id: account.id,
    code: account.code,
    name: account.name,
    currencyCode: account.currencyCode,
    accountClass: account.accountClass,
    isControlAccount: account.isControlAccount,
    designation: account.designation,
    usable: account.status === 'ACTIVE' && account.usage === 'POSTABLE',
  };
}

/** The platform's rule for one role (`AccountMappingPolicy`): the class, the designation the role asks
 * for (none for most), and control accounts only where the role takes one. */
export function canHoldRole(account: MappableAccount, role: AccountRole): boolean {
  return (
    account.usable &&
    role.classes.includes(account.accountClass) &&
    (account.designation === (role.designation ?? null) ||
      (account.designation !== null && account.designation === role.alsoDesignated)) &&
    (role.control || !account.isControlAccount)
  );
}

/** The roles, in order, that `mapped` leaves without an account. */
export function unmappedRoleLabels(mapped: readonly string[]): string[] {
  return ROLES.filter((role) => !mapped.includes(role.value)).map((role) => role.label);
}
