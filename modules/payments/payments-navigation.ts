import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import PointOfSaleOutlined from '@mui/icons-material/PointOfSaleOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import { SETTLEMENT_ACCOUNT_VIEW, TILL_VIEW } from './payments-permissions';

/** Payments navigation. */
export const paymentsNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/payments/tills',
    label: 'Tills and cash',
    icon: PointOfSaleOutlined,
    requiresAny: [TILL_VIEW],
    anyBranch: true,
  },
  {
    href: '/payments/accounts',
    label: 'Accounts and layouts',
    icon: AccountBalanceOutlined,
    requiresAny: [SETTLEMENT_ACCOUNT_VIEW],
    tenantWide: true,
    // The page's other tab, with its records.
    ownPages: /^\/payments\/file-layouts(\/|$)/,
  },
];
