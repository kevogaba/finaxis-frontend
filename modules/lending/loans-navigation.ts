import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import CalculateOutlined from '@mui/icons-material/CalculateOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import RuleOutlined from '@mui/icons-material/RuleOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';

/** Loans navigation. */
export const loansNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/loans/products',
    label: 'Products',
    icon: CategoryOutlined,
    requiresAny: ['loan_product.view'],
    tenantWide: true,
  },
  {
    href: '/loans/calculator',
    label: 'Calculator',
    icon: CalculateOutlined,
    requiresAny: ['loan_product.view'],
    tenantWide: true,
  },
  {
    href: '/loans/approval-rules',
    label: 'Approval rules',
    icon: RuleOutlined,
    requiresAny: ['loan_policy.view'],
    tenantWide: true,
  },
  {
    // Two tabs of one page. Somebody who reads only the second is sent on to it.
    href: '/loans/insiders',
    label: 'Insiders and capital',
    icon: BadgeOutlined,
    requiresAny: ['loan_insider.view', 'core_capital.view'],
    tenantWide: true,
    ownPages: /^\/loans\/core-capital(\/|$)/,
  },
];
