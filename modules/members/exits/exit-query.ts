/** The exits of one member, on their record. */
export const exitsHref = (memberId: string) => `/members/${memberId}/exits`;
export const newExitHref = (memberId: string) => `${exitsHref(memberId)}/new`;

/** What an exit can need, one for each kind, as the address of its form names it. */
export const EVIDENCE_ITEMS = ['signed-form', 'death-record', 'resolution'] as const;
export type EvidenceItem = (typeof EVIDENCE_ITEMS)[number];

/** Where the open exit's evidence is added. A member has one open exit at most. */
export const evidenceHref = (memberId: string, item: EvidenceItem) =>
  `${exitsHref(memberId)}/evidence/${item}`;
