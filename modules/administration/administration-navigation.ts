import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import BalanceOutlined from '@mui/icons-material/BalanceOutlined';
import EventNoteOutlined from '@mui/icons-material/EventNoteOutlined';
import EventOutlined from '@mui/icons-material/EventOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import GavelOutlined from '@mui/icons-material/GavelOutlined';
import GroupOutlined from '@mui/icons-material/GroupOutlined';
import DashboardOutlined from '@mui/icons-material/DashboardOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import MenuBookOutlined from '@mui/icons-material/MenuBookOutlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import SmsOutlined from '@mui/icons-material/SmsOutlined';
import TuneOutlined from '@mui/icons-material/TuneOutlined';
import VerifiedUserOutlined from '@mui/icons-material/VerifiedUserOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';

/**
 * Tenant Administration navigation, in spec §8's order: Overview, Approval queue, Users & access,
 * Branches, Roles & permissions, Authority limits, Settings, Regulatory profile, By-laws, Message templates,
 * Business date, Business calendar, Audit trail, Configuration changes. Each stack layer inserts its
 * page at its place when it ships, with `requiresAny` set to the page's read permission, and
 * `tenantWide` when the platform checks that read tenant-wide (BG-33): every page here except the
 * target-aware Branches, which `anyBranch` also shows for a `branch.view` held at any branch (BG-03).
 */
export const administrationNavigationItems: readonly WorkspaceNavigationItem[] = [
  { href: '/admin', label: 'Overview', icon: DashboardOutlined },
  // Spec §8: either decision opens the queue; each tab needs its own codes (layer 12, Ruling 2).
  {
    href: '/admin/approvals',
    label: 'Approval queue',
    icon: FactCheckOutlined,
    requiresAny: ['user.approve', 'branch.approve'],
  },
  {
    href: '/admin/users',
    label: 'Users & access',
    icon: GroupOutlined,
    requiresAny: ['user.view'],
    tenantWide: true,
  },
  {
    href: '/admin/branches',
    label: 'Branches',
    icon: AccountTreeOutlined,
    requiresAny: ['branch.view'],
    // BG-03: `GET /branches` answers a branch-scoped `branch.view` with its branches, at All
    // branches too.
    anyBranch: true,
  },
  {
    href: '/admin/roles',
    label: 'Roles & permissions',
    icon: VerifiedUserOutlined,
    requiresAny: ['role.view'],
    tenantWide: true,
  },
  {
    href: '/admin/authority-limits',
    label: 'Authority limits',
    icon: BalanceOutlined,
    // GET /tenant/authority-limits checks authority_limit.view tenant-wide (#508).
    requiresAny: ['authority_limit.view'],
    tenantWide: true,
  },
  {
    href: '/admin/settings',
    label: 'Settings',
    icon: SettingsOutlined,
    requiresAny: ['settings.view'],
    tenantWide: true,
  },
  {
    href: '/admin/regulatory-profile',
    label: 'Regulatory profile',
    icon: GavelOutlined,
    // GET /tenant/regulatory-profile checks regulatory_policy.view tenant-wide (ADR 0060 W2).
    requiresAny: ['regulatory_policy.view'],
    tenantWide: true,
  },
  {
    href: '/admin/bylaws',
    label: 'By-laws',
    icon: MenuBookOutlined,
    // GET /tenant/bylaws checks bylaw.view tenant-wide: by-laws carry no branch (ADR 0062 D6).
    requiresAny: ['bylaw.view'],
    tenantWide: true,
  },
  {
    href: '/admin/message-templates',
    label: 'Message templates',
    icon: SmsOutlined,
    // GET /tenant/notification-templates checks its view tenant-wide: a template has no branch.
    requiresAny: ['notification_template.view'],
    tenantWide: true,
  },
  {
    href: '/admin/business-date',
    label: 'Business date',
    icon: EventOutlined,
    requiresAny: ['business_date.view'],
    tenantWide: true,
  },
  {
    href: '/admin/business-calendar',
    label: 'Business calendar',
    icon: EventNoteOutlined,
    // The read is target-aware (ADR 0060 Q8): a branch-scoped holder sees its branches' closures.
    requiresAny: ['business_calendar.view'],
    anyBranch: true,
  },
  {
    href: '/admin/audit',
    label: 'Audit trail',
    icon: Inventory2Outlined,
    requiresAny: ['audit.view'],
    tenantWide: true,
  },
  {
    href: '/admin/configuration-changes',
    label: 'Change history',
    icon: TuneOutlined,
    // GET /tenant/configuration-changes checks config_change.view tenant-wide (ADR 0060 D9).
    requiresAny: ['config_change.view'],
    tenantWide: true,
  },
];
