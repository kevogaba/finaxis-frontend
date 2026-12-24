import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { holdsAccountingCode } from './accounting-permissions';

export interface AccountingCapability {
  id: string;
  label: string;
  detail: string;
}

interface CapabilityGroup {
  id: string;
  label: string;
  codes: readonly string[];
}

/** One row per capability group, in display order. A group is held when any of its codes is
 * held where the platform checks it (journal and report codes anywhere, the rest tenant-wide); its detail names the scope of the held codes. */
const CAPABILITY_GROUPS: readonly CapabilityGroup[] = [
  { id: 'chart.view', label: 'View the chart of accounts', codes: ['gl_account.view'] },
  {
    id: 'chart.maintain',
    label: 'Maintain the chart',
    codes: ['gl_account.create', 'gl_account.update', 'gl_account.submit'],
  },
  { id: 'chart.approve', label: 'Approve chart changes', codes: ['gl_account.approve'] },
  {
    id: 'template.request',
    label: 'Request a chart template',
    codes: ['chart_template.adopt'],
  },
  {
    id: 'template.approve',
    label: 'Approve a chart template',
    codes: ['chart_template.approve'],
  },
  { id: 'mapping.view', label: 'View account mapping sets', codes: ['account_mapping.view'] },
  {
    id: 'mapping.prepare',
    label: 'Prepare account mapping sets',
    codes: ['account_mapping.propose'],
  },
  {
    id: 'mapping.approve',
    label: 'Approve and retire account mapping sets',
    codes: ['account_mapping.approve'],
  },
  { id: 'rule.view', label: 'View posting rules', codes: ['posting_rule.view'] },
  {
    id: 'rule.prepare',
    label: 'Prepare posting rules',
    codes: ['posting_rule.create', 'posting_rule.update', 'posting_rule.submit'],
  },
  {
    id: 'rule.approve',
    label: 'Approve and retire posting rules',
    codes: ['posting_rule.approve'],
  },
  {
    id: 'fiscal.run',
    label: 'Run the fiscal calendar',
    codes: [
      'fiscal_period.open',
      'fiscal_period.close',
      'fiscal_period.reopen',
      'fiscal_period.lock',
    ],
  },
  {
    id: 'opening.prepare',
    label: 'Prepare opening balances',
    codes: ['opening_balance.prepare'],
  },
  {
    id: 'opening.approve',
    label: 'Approve opening balances',
    codes: ['opening_balance.approve'],
  },
  {
    id: 'appropriation.read',
    label: 'View surplus appropriations',
    codes: ['appropriation.view'],
  },
  {
    id: 'appropriation.prepare',
    label: 'Prepare surplus appropriations',
    codes: ['appropriation.prepare'],
  },
  {
    id: 'appropriation.approve',
    label: 'Approve surplus appropriations',
    codes: ['appropriation.approve'],
  },
  {
    id: 'journal.prepare',
    label: 'Prepare manual journals',
    codes: ['journal.create_manual', 'journal.submit'],
  },
  { id: 'journal.approve', label: 'Approve journals', codes: ['journal.approve'] },
  { id: 'journal.reverse', label: 'Reverse journals', codes: ['journal.reverse'] },
  { id: 'journal.read', label: 'Read posted journals', codes: ['journal.view'] },
  { id: 'report.read', label: 'Read reports', codes: ['accounting_report.view'] },
  { id: 'rate.read', label: 'View exchange rates', codes: ['exchange_rate.view'] },
  { id: 'rate.propose', label: 'Propose exchange rates', codes: ['exchange_rate.propose'] },
  { id: 'rate.approve', label: 'Approve exchange rates', codes: ['exchange_rate.approve'] },
  {
    id: 'rate-tolerance.propose',
    label: 'Propose exchange rate tolerances',
    codes: ['exchange_rate_tolerance.propose'],
  },
  {
    id: 'rate-tolerance.approve',
    label: 'Approve and retire exchange rate tolerances',
    codes: ['exchange_rate_tolerance.approve'],
  },
  {
    id: 'threshold.propose',
    label: 'Propose balance watch thresholds',
    codes: ['balance_watch_threshold.propose'],
  },
  {
    id: 'threshold.approve',
    label: 'Approve balance watch thresholds',
    codes: ['balance_watch_threshold.approve'],
  },
  { id: 'revaluation.read', label: 'View FX revaluations', codes: ['fx_revaluation.view'] },
  { id: 'revaluation.run', label: 'Run FX revaluations', codes: ['fx_revaluation.run'] },
];

/**
 * The accounting groups the holder can act on or read, from permissions alone (UI summary; the
 * backend stays the authority). `detail` is "organisation-wide" when every held code of the group
 * is held tenant-wide, and "at some branches only" otherwise.
 */
export function accountingCapabilities(holder: PermissionHolder): AccountingCapability[] {
  return CAPABILITY_GROUPS.flatMap((group) => {
    const held = group.codes.filter((code) => holdsAccountingCode(holder, code));
    if (held.length === 0) return [];
    const organisationWide = held.every((code) => canTenantWide(holder, code));
    return [
      {
        id: group.id,
        label: group.label,
        detail: organisationWide ? 'organisation-wide' : 'at some branches only',
      },
    ];
  });
}
