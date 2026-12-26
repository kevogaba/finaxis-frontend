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
    help: 'Deposits owed to members, whether withdrawable or fixed-term.',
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
    help: 'Items in transit between two steps of one process.',
    classes: ['ASSET', 'LIABILITY'],
    control: false,
  },
  {
    value: 'DIVIDEND_RESERVE',
    label: 'Dividend reserve',
    help: 'Surplus set aside for dividends when the year was appropriated.',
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
  /** Active, postable and without a designation: the part of the rule no role changes. */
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
    usable:
      account.status === 'ACTIVE' && account.usage === 'POSTABLE' && account.designation === null,
  };
}

/** The platform's rule for one role (`AccountMappingPolicy`): the class, and control accounts only
 * where the role takes one. */
export function canHoldRole(account: MappableAccount, role: AccountRole): boolean {
  return (
    account.usable &&
    role.classes.includes(account.accountClass) &&
    (role.control || !account.isControlAccount)
  );
}

/** The roles, in order, that `mapped` leaves without an account. */
export function unmappedRoleLabels(mapped: readonly string[]): string[] {
  return ROLES.filter((role) => !mapped.includes(role.value)).map((role) => role.label);
}
