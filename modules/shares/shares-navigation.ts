import CategoryOutlined from '@mui/icons-material/CategoryOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import { SHARE_PRODUCT_VIEW } from './shares-permissions';

/** Shares navigation. */
export const sharesNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/shares/products',
    label: 'Products',
    icon: CategoryOutlined,
    requiresAny: [SHARE_PRODUCT_VIEW],
    tenantWide: true,
  },
];
