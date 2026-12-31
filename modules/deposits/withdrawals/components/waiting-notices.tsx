import Link from '@mui/material/Link';
import { DescriptionList } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import { formatMoney } from '../../products/deposit-product-rules';
import type { Withdrawal } from '../withdrawal-contract';
import { noticeIsOver, NOTICES_PATH, withdrawalPath } from '../withdrawal-rules';

/** The withdrawals announced on one account that still wait. */
export function WaitingNotices({
  notices,
  total,
  today,
}: {
  notices: readonly Withdrawal[];
  total: number;
  today: string;
}) {
  return (
    <SectionCard
      title="Notice given"
      description="The member announced these withdrawals. No money is held for them."
    >
      <DescriptionList
        items={notices.map((notice) => ({
          label: noticeIsOver(notice, today)
            ? 'Can be paid now'
            : notice.availableOn === null
              ? 'Waiting'
              : `Can be paid from ${formatBusinessDate(notice.availableOn, 'short')}`,
          value: (
            <Link component={NextLink} href={withdrawalPath(notice.id)}>
              {formatMoney(notice.amount, notice.currencyCode)}
            </Link>
          ),
        }))}
      />
      {total > notices.length && (
        <Link component={NextLink} href={NOTICES_PATH} variant="body2">
          {`${String(total)} wait on this account. See every notice`}
        </Link>
      )}
    </SectionCard>
  );
}
