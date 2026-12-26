import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined';
import BusinessCenterOutlined from '@mui/icons-material/BusinessCenterOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import PublishedWithChangesOutlined from '@mui/icons-material/PublishedWithChangesOutlined';
import PersonOffOutlined from '@mui/icons-material/PersonOffOutlined';
import PersonSearchOutlined from '@mui/icons-material/PersonSearchOutlined';
import PrivacyTipOutlined from '@mui/icons-material/PrivacyTipOutlined';
import UploadFileOutlined from '@mui/icons-material/UploadFileOutlined';
import type { WorkspaceNavigationItem } from '@/components/shell/navigation-items';
import {
  DATA_REQUEST_VIEW,
  EMPLOYER_VIEW,
  MEMBER_IMPORT,
  MEMBER_IMPORT_APPROVE,
  MEMBER_VIEW,
} from './members-permissions';

/** Members navigation. The Register is the workspace's landing page: there is no overview. */
export const membersNavigationItems: readonly WorkspaceNavigationItem[] = [
  {
    href: '/members',
    label: 'Register',
    icon: GroupsOutlined,
    requiresAny: [MEMBER_VIEW],
    anyBranch: true,
    // A member's record: `/members/<uuid>` and its tabs.
    ownPages: /^\/members\/[0-9a-f]{8}-[0-9a-f-]{27}(\/|$)/i,
  },
  {
    href: '/members/applications',
    label: 'Applications',
    icon: AssignmentOutlined,
    requiresAny: [MEMBER_VIEW],
    anyBranch: true,
  },
  {
    href: '/members/changes',
    label: 'Changes',
    icon: PublishedWithChangesOutlined,
    requiresAny: [MEMBER_VIEW],
    anyBranch: true,
  },
  {
    href: '/members/exits',
    label: 'Exits',
    icon: PersonOffOutlined,
    requiresAny: [MEMBER_VIEW],
    anyBranch: true,
  },
  {
    href: '/members/kyc-reviews',
    label: 'KYC reviews',
    icon: FactCheckOutlined,
    requiresAny: [MEMBER_VIEW],
    anyBranch: true,
  },
  {
    href: '/members/find',
    label: 'Find a member',
    icon: PersonSearchOutlined,
    requiresAny: [MEMBER_VIEW],
    anyBranch: true,
  },
  {
    href: '/members/employers',
    label: 'Employers',
    icon: BusinessCenterOutlined,
    requiresAny: [EMPLOYER_VIEW],
    anyBranch: true,
  },
  {
    href: '/members/data-requests',
    label: 'Data requests',
    icon: PrivacyTipOutlined,
    requiresAny: [DATA_REQUEST_VIEW],
    tenantWide: true,
  },
  {
    href: '/members/imports',
    label: 'Imports',
    icon: UploadFileOutlined,
    requiresAny: [MEMBER_IMPORT, MEMBER_IMPORT_APPROVE],
    tenantWide: true,
  },
];
