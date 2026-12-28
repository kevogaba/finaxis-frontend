import { z } from 'zod';
import { keysetPageSchema } from '@/lib/api/cursor-paging';
import { actorRefSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Wire shapes for the chart of accounts (contract B.3, `GlAccountResponse`). Enum fields are open
 * strings: a value the backend adds parses and displays as `Unknown (VALUE)` (see reference-data).
 * The camelCase transform lives only here.
 */
const glAccountWireSchema = z.object({
  id: uuidSchema,
  code: z.string(),
  name: z.string(),
  account_class: z.string(),
  usage: z.string(),
  status: z.string(),
  normal_balance: z.string(),
  parent_account_id: uuidSchema.nullable(),
  description: z.string().nullable(),
  is_contra_account: z.boolean(),
  manual_posting_allowed: z.boolean(),
  is_control_account: z.boolean(),
  control_subledger_kind: z.string().nullable(),
  currency_code: z.string(),
  designation: z.string().nullable(),
  balance_watch: z.string().nullable(),
  is_monetary: z.boolean(),
  status_reason: z.string().nullable(),
  row_version: z.number().int(),
  created_by: actorRefSchema,
  submitted_by: actorRefSchema,
  approved_by: actorRefSchema,
});

export const glAccountSchema = glAccountWireSchema.transform((account) => ({
  id: account.id,
  code: account.code,
  name: account.name,
  accountClass: account.account_class,
  usage: account.usage,
  status: account.status,
  normalBalance: account.normal_balance,
  parentAccountId: account.parent_account_id,
  description: account.description,
  isContraAccount: account.is_contra_account,
  manualPostingAllowed: account.manual_posting_allowed,
  isControlAccount: account.is_control_account,
  controlSubledgerKind: account.control_subledger_kind,
  currencyCode: account.currency_code,
  designation: account.designation,
  balanceWatch: account.balance_watch,
  isMonetary: account.is_monetary,
  statusReason: account.status_reason,
  rowVersion: account.row_version,
  createdBy: account.created_by,
  submittedBy: account.submitted_by,
  approvedBy: account.approved_by,
}));

export type GlAccount = z.output<typeof glAccountSchema>;

/** A keyset page: `next_cursor` is the last account code returned, for any full page. */
export const glAccountPageSchema = keysetPageSchema(glAccountSchema);

/** `GlAccountAncestryResponse`: the ancestors, root first, not including the account itself. */
export const ancestrySchema = z.object({ items: z.array(glAccountSchema) });
