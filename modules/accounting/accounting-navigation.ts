import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import ListAltOutlined from '@mui/icons-material/ListAltOutlined';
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
];
