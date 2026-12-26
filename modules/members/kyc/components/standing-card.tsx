import { DescriptionList } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import type { Loaded } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { MemberReadProblem } from '@/modules/members/record/components/member-read-problem';
import type { GuarantorEligibility, MemberStanding } from '../kyc-contract';
import { guarantorText, signingText, standingLimits } from '../kyc-rules';

/** What a member can do now: whatever limits them, and whether their KYC is up to date. */
export function StandingCard({
  standing,
  guarantor,
}: {
  standing: Loaded<MemberStanding>;
  guarantor: Loaded<GuarantorEligibility>;
}) {
  if (!standing.ok) {
    return (
      <SectionCard title="Standing">
        <MemberReadProblem problem={standing.problem} />
      </SectionCard>
    );
  }
  const { kycCurrent, kycDueOn, restrictions, mandate } = standing.value;
  const limits = standingLimits(restrictions);
  return (
    <SectionCard title="Standing">
      <DescriptionList
        items={[
          {
            label: 'Limits',
            value:
              limits.length === 0 ? (
                'Nothing'
              ) : (
                <ul className="m-0 grid list-none gap-1 p-0">
                  {limits.map((limit) => (
                    <li key={limit}>{limit}</li>
                  ))}
                </ul>
              ),
          },
          {
            label: 'KYC',
            value: (
              <StatusChip
                value={kycCurrent ? 'CURRENT' : 'EXPIRED'}
                label={kycCurrent ? 'Up to date' : 'Out of date'}
                tone={kycCurrent ? 'success' : 'error'}
              />
            ),
          },
          {
            label: 'Next KYC review',
            value: kycDueOn === null ? 'None scheduled' : formatBusinessDate(kycDueOn, 'short'),
          },
          ...(mandate === null ? [] : [{ label: 'Signatories', value: signingText(mandate) }]),
          ...(guarantor.ok
            ? [
                {
                  label: 'Can guarantee a loan',
                  value: guarantorText(guarantor.value, restrictions),
                },
              ]
            : []),
        ]}
      />
      {!guarantor.ok && <MemberReadProblem problem={guarantor.problem} />}
    </SectionCard>
  );
}
