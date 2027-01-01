import CalculateOutlined from '@mui/icons-material/CalculateOutlined';
import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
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
];
