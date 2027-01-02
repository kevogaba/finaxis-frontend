import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { apiGet } from '@/lib/api/tenant-api';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { settingSchema, settingsPageSchema, switchStatesSchema } from './settings-contract';
import { RECEIPTS_ONLY_KEY } from './settings-rules';

/**
 * One page at the backend's maximum size (contract §A).
 * ponytail: the catalogue is six keys plus a few stored extras; the page captions it if there are
 * ever more than 100.
 */
export function listSettings() {
  return apiGet('/api/v1/tenant/settings?size=100', settingsPageSchema);
}

/** Every check a second person makes, read once a request. */
const getSwitchStates = cache(() =>
  load(apiGet('/api/v1/tenant/maker-checker-switches', switchStatesSchema)),
);

export type MakerCheckerKind =
  | 'user_invites'
  | 'branch_creation'
  | 'bylaws'
  | 'employers'
  | 'identity_verification'
  | 'member_applications'
  | 'member_changes'
  | 'kyc_reviews'
  | 'member_import'
  | 'member_import_verification'
  | 'member_status'
  | 'member_exit_cancellation'
  | 'member_exit_completion'
  | 'share_products'
  | 'share_transfers'
  | 'share_reversals'
  | 'share_offsets'
  | 'dividends'
  | 'deposit_products'
  | 'deposit_accounts'
  | 'deposit_holds'
  | 'deposit_interest'
  | 'deposit_offsets'
  | 'unclaimed_assets'
  | 'loan_policies'
  | 'loan_products'
  | 'loan_insiders'
  | 'loan_waivers'
  | 'core_capital'
  | 'settlement_accounts'
  | 'till_variances'
  | 'cash_transfers'
  | 'teller_limits'
  | 'receipt_reversals'
  | 'member_payout_accounts'
  | 'payout_batches'
  | 'suspense_resolutions'
  | 'checkoff_shortfalls'
  | 'end_of_day_overrides';

/**
 * A maker-checker switch (BG-08, ADR 0032): on unless the tenant stored the literal `"false"`
 * (MakerCheckerPolicy). Without `settings.view` tenant-wide the setting itself can't be read, so
 * the list every member may read answers (MG-26). `unknown` when the read fails, so the decision
 * stays enabled and the platform's named refusal explains itself (decision Q4); a lost session or a
 * stale context still redirects (`load`).
 */
export async function readMakerCheckerSwitch(
  kind: MakerCheckerKind,
  holder: PermissionHolder,
): Promise<SwitchState> {
  const key = `require_maker_checker_for_${kind}`;
  if (!canTenantWide(holder, 'settings.view')) {
    const states = await getSwitchStates();
    const required = states.ok ? states.value.get(key) : undefined;
    return required === undefined ? 'unknown' : required ? 'on' : 'off';
  }
  const read = await load(apiGet(`/api/v1/tenant/settings/${key}`, settingSchema));
  if (!read.ok) return 'unknown';
  return read.value.value === 'false' ? 'off' : 'on';
}

/** The switch where it matters: only to somebody about to decide on what they made themselves. */
export const switchForOwn = async (
  own: boolean,
  kind: MakerCheckerKind,
  holder: PermissionHolder,
): Promise<SwitchState> => (own ? readMakerCheckerSwitch(kind, holder) : 'on');

/**
 * Whether every payment comes through a receipt (platform #583): payments for shares can then only be
 * taken there. `unknown` as for a maker-checker switch: the platform's refusal explains itself.
 */
export async function readReceiptsOnly(holder: PermissionHolder): Promise<SwitchState> {
  if (!canTenantWide(holder, 'settings.view')) return 'unknown';
  const read = await load(apiGet(`/api/v1/tenant/settings/${RECEIPTS_ONLY_KEY}`, settingSchema));
  if (!read.ok) return 'unknown';
  return read.value.value === 'true' ? 'on' : 'off';
}
