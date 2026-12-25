import type { FakeChangeSide, FakeMember } from './state.mts';

/** What the member holds now of the sections a change states. */
export function sideOf(member: FakeMember, stated: FakeChangeSide): FakeChangeSide {
  const bare = <T extends { id: string }>(items: readonly T[] | undefined) =>
    (items ?? []).map(({ id: _id, ...rest }) => rest);
  return {
    ...(stated.homeBranchId !== undefined && { homeBranchId: member.homeBranchId }),
    ...(stated.person && { person: member.person }),
    ...(stated.name !== undefined && { name: member.displayName }),
    ...(stated.addresses && { addresses: member.addresses ?? [] }),
    ...(stated.preferredLanguage !== undefined && {
      preferredLanguage: member.preferredLanguage ?? 'en',
    }),
    ...(stated.identifiers && {
      identifiers: (member.identifiers ?? []).map(({ type, value, expiresOn }) => ({
        type,
        value,
        ...(expiresOn !== undefined && { expiresOn }),
      })),
    }),
    ...(stated.relatedParties && { relatedParties: bare(member.relatedParties) }),
    ...(stated.employments && { employments: bare(member.employments) }),
    ...(stated.mandate && {
      mandate: { mandateRule: member.mandateRule, signatories: member.signatories ?? [] },
    }),
  };
}
