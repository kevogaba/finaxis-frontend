import type { Metadata } from 'next';
import { SettingsTab } from '@/modules/administration/settings/components/settings-tab';

export const metadata: Metadata = { title: 'Payment settings' };

export default function PaymentSettingsPage() {
  return <SettingsTab section="payments" />;
}
