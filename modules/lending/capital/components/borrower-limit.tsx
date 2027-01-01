import Alert from '@mui/material/Alert';
import { DescriptionList } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { formatBusinessDate } from '@/lib/format';
import { formatMoney, percent } from '../../products/loan-product-rules';
import type { CapitalFigure } from '../capital-contract';
import { shareOf, type LegalShares } from '../capital-rules';

interface BorrowerLimitProps {
  /** The figure loans are checked against, if there is one. */
  figure: CapitalFigure | null;
  /** What the law allows, or `null` where this reader can't see it. */
  shares: LegalShares | null;
}

/** The most one member may owe now: the law's share of the figure in use. */
export function BorrowerLimit({ figure, shares }: BorrowerLimitProps) {
  if (figure === null) {
    return (
      <Alert severity="warning">
        No core capital is approved yet, so no loan application can be checked.
      </Alert>
    );
  }
  const limit = (share: string | null) =>
    share === null
      ? "The regulatory pack doesn't say"
      : `${formatMoney(shareOf(figure, share), figure.currencyCode)}, which is ${percent(share)}`;
  return (
    <SectionCard
      title="The most one member may owe"
      description={`Worked out from the core capital of ${formatBusinessDate(figure.asOf, 'long')}, for all of a member's loans together.`}
    >
      {shares === null ? (
        <Alert severity="info">
          The share comes from your institution&apos;s regulatory pack, which couldn&apos;t be read
          for you.
        </Alert>
      ) : (
        <>
          {(shares.secured === null || shares.other === null) && (
            <Alert severity="warning" sx={{ mb: 3 }}>
              The regulatory pack is missing a limit, so loan applications can&apos;t be checked
              against it. Ask your platform administrator to add it.
            </Alert>
          )}
          <DescriptionList
            items={[
              {
                label: 'For loans their own deposits cover in full',
                value: limit(shares.secured),
              },
              { label: 'For any other loan', value: limit(shares.other) },
            ]}
          />
        </>
      )}
    </SectionCard>
  );
}
