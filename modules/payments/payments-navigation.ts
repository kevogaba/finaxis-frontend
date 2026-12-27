import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import { SETTLEMENT_ACCOUNT_VIEW } from './payments-permissions';

/** Payments navigation. */
export const paymentsNavigationItems: readonly WorkspaceNavigationItem[] = [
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
