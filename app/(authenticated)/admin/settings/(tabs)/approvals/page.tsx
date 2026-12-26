import type { Metadata } from 'next';
import { SettingsTab } from '@/modules/administration/settings/components/settings-tab';

export const metadata: Metadata = { title: 'Approval settings' };

export default function ApprovalSettingsPage() {
  return <SettingsTab section="approvals" />;
}
