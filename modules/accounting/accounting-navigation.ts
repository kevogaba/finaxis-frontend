import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import AltRouteOutlined from '@mui/icons-material/AltRouteOutlined';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import CurrencyExchangeOutlined from '@mui/icons-material/CurrencyExchangeOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import FlagOutlined from '@mui/icons-material/FlagOutlined';
import ListAltOutlined from '@mui/icons-material/ListAltOutlined';
import MenuBookOutlined from '@mui/icons-material/MenuBookOutlined';
import AssessmentOutlined from '@mui/icons-material/AssessmentOutlined';
import PieChartOutlined from '@mui/icons-material/PieChartOutlined';
import RuleOutlined from '@mui/icons-material/RuleOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import SwapVertOutlined from '@mui/icons-material/SwapVertOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/workspace-navigation';

/**
 * Accounting navigation. Overview is open to every holder of an accounting view code (the module
 * gate lives in `holdsAccountingAccess`). Each later slice inserts its page with `requiresAny` set
 * to the page's read code, `tenantWide` for chart, fiscal and posting-rule reads, and `anyBranch`
 * for journal and report reads (spec "Branch awareness").
 */
export const accountingNavigationItems: readonly WorkspaceNavigationItem[] = [
  { href: '/accounting', label: 'Overview', icon: AccountBalanceOutlined },
  {
    href: '/accounting/accounts',
    label: 'Chart of accounts',
    icon: ListAltOutlined,
    requiresAny: ['gl_account.view'],
    tenantWide: true,
  },
  {
    href: '/accounting/fiscal',
    label: 'Fiscal calendar',
    icon: CalendarMonthOutlined,
    requiresAny: ['fiscal_period.view'],
    tenantWide: true,
  },
  {
    href: '/accounting/opening-balances',
    label: 'Opening balances',
    icon: FlagOutlined,
    requiresAny: ['opening_balance.view'],
    tenantWide: true,
  },
  {
    href: '/accounting/appropriations',
    label: 'Appropriations',
    icon: PieChartOutlined,
    requiresAny: ['appropriation.view'],
    tenantWide: true,
  },
  {
    href: '/accounting/mapping-sets',
    label: 'Account mapping',
    icon: AltRouteOutlined,
    requiresAny: ['account_mapping.view'],
    tenantWide: true,
  },
  {
    href: '/accounting/posting-rules',
    label: 'Posting rules',
    icon: RuleOutlined,
    requiresAny: ['posting_rule.view'],
    tenantWide: true,
  },
  {
    href: '/accounting/manual-journals',
    label: 'Manual journals',
    icon: ReceiptLongOutlined,
    requiresAny: ['journal.view'],
    tenantWide: true,
  },
  {
    href: '/accounting/journals',
    label: 'Posted journals',
    icon: MenuBookOutlined,
    requiresAny: ['journal.view'],
    anyBranch: true,
  },
  {
    href: '/accounting/reports',
    label: 'Reports',
    icon: AssessmentOutlined,
    requiresAny: ['accounting_report.view'],
    anyBranch: true,
  },
  {
    href: '/accounting/exchange-rates',
    label: 'Exchange rates',
    icon: CurrencyExchangeOutlined,
    requiresAny: ['exchange_rate.view'],
    tenantWide: true,
  },
  {
    href: '/accounting/fx-revaluations',
    label: 'FX revaluations',
    icon: SwapVertOutlined,
    requiresAny: ['fx_revaluation.view'],
    tenantWide: true,
  },
  {
    href: '/accounting/approvals',
    label: 'Approvals',
    icon: FactCheckOutlined,
    requiresAny: [
      'journal.approve',
      'gl_account.approve',
      'chart_template.approve',
      'fiscal_period.close',
      'opening_balance.approve',
      'appropriation.approve',
      'exchange_rate.approve',
      'exchange_rate_tolerance.approve',
    ],
    tenantWide: true,
  },
];
