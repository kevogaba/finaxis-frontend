import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import PendingActionsOutlined from '@mui/icons-material/PendingActionsOutlined';
import SwapHorizOutlined from '@mui/icons-material/SwapHorizOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import { DIVIDEND_VIEW, SHARE_ACCOUNT_VIEW, SHARE_PRODUCT_VIEW } from './shares-permissions';

/** Shares navigation. */
export const sharesNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/shares/accounts',
    label: 'Accounts',
    icon: AccountBalanceWalletOutlined,
    requiresAny: [SHARE_ACCOUNT_VIEW],
    anyBranch: true,
  },
  {
    href: '/shares/requests',
    label: 'Requests',
    icon: SwapHorizOutlined,
    requiresAny: [SHARE_ACCOUNT_VIEW],
    anyBranch: true,
  },
  {
    href: '/shares/behind',
    label: 'Behind on shares',
    icon: PendingActionsOutlined,
    requiresAny: [SHARE_ACCOUNT_VIEW],
    anyBranch: true,
  },
  {
    href: '/shares/dividends',
    label: 'Dividends',
    icon: PaymentsOutlined,
    requiresAny: [DIVIDEND_VIEW],
    tenantWide: true,
  },
  {
    href: '/shares/products',
    label: 'Products',
    icon: CategoryOutlined,
    requiresAny: [SHARE_PRODUCT_VIEW],
    tenantWide: true,
  },
];
