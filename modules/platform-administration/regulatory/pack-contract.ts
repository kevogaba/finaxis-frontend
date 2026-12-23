import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The platform's regulatory packs and their versions (`/api/v1/platform/regulatory-packs`, ADR 0060
 * W1, W2). Snake_case on the wire, camelCase for the pages. Dates stay `dd-MM-yyyy` (business dates,
 * with no zone); instants are offset ISO strings the page formats.
 */

export const PACK_STATUSES = ['ACTIVE', 'RETIRED'] as const;
export type PackStatus = (typeof PACK_STATUSES)[number];

export const PACK_VERSION_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'SUPERSEDED',
] as const;
export type PackVersionStatus = (typeof PACK_VERSION_STATUSES)[number];

/**
 * One regulatory pack (the list's item, and the record's facts). The institution wizard reads only
 * the first five fields; the record also shows the regulator and the licence class.
 */
export const regulatoryPackSchema = z
  .object({
    id: uuidSchema,
    pack_code: z.string(),
    market_code: z.string(),
    regulator: z.string(),
    licence_class: z.string(),
    name: z.string(),
    status: z.enum(PACK_STATUSES),
  })
  .transform((pack) => ({
    id: pack.id,
    packCode: pack.pack_code,
    marketCode: pack.market_code,
    regulator: pack.regulator,
    licenceClass: pack.licence_class,
    name: pack.name,
    status: pack.status,
  }));

export type RegulatoryPack = z.output<typeof regulatoryPackSchema>;

export const regulatoryPackPageSchema = pageSchema(regulatoryPackSchema);

/** A picker option: the pack's code is the value, its name and code the label. */
export interface PackOption {
  value: string;
  label: string;
}

const versionFields = {
  id: uuidSchema,
  pack_id: uuidSchema,
  version_number: z.number().int(),
  status: z.enum(PACK_VERSION_STATUSES),
  status_reason: z.string().nullable(),
  effective_from: businessDateSchema,
  effective_to: businessDateSchema.nullable(),
  change_summary: z.string(),
  parameter_revision: z.number().int(),
  content_digest: z.string().nullable(),
  proposed_by: uuidSchema,
  submitted_by: uuidSchema.nullable(),
  submitted_at: instantSchema.nullable(),
  approved_by: uuidSchema.nullable(),
  approved_at: instantSchema.nullable(),
};

/** A version as the list shows it: its facts, without the parameters. */
export const regulatoryPackVersionSchema = z.object(versionFields).transform((version) => ({
  id: version.id,
  packId: version.pack_id,
  versionNumber: version.version_number,
  status: version.status,
  statusReason: version.status_reason,
  effectiveFrom: version.effective_from,
  effectiveTo: version.effective_to,
  changeSummary: version.change_summary,
  parameterRevision: version.parameter_revision,
  contentDigest: version.content_digest,
  proposedBy: version.proposed_by,
  submittedBy: version.submitted_by,
  submittedAt: version.submitted_at,
  approvedBy: version.approved_by,
  approvedAt: version.approved_at,
}));

export type RegulatoryPackVersion = z.output<typeof regulatoryPackVersionSchema>;

export const regulatoryPackVersionPageSchema = pageSchema(regulatoryPackVersionSchema);

/** One cited parameter of a version. The value is the stored JSON, read by type on the page. */
export const packParameterSchema = z
  .object({
    parameter_key: z.string().min(1),
    value_type: z.string(),
    value: z.unknown(),
    source_citation: z.string(),
  })
  .transform((parameter) => ({
    key: parameter.parameter_key,
    valueType: parameter.value_type,
    value: parameter.value,
    sourceCitation: parameter.source_citation,
  }));

export type PackParameter = z.output<typeof packParameterSchema>;

/** A version with its parameters at their current revision (at most 100, by key). */
export const regulatoryPackVersionDetailSchema = z
  .object({ ...versionFields, parameters: z.array(packParameterSchema) })
  .transform(({ parameters, ...version }) => ({
    id: version.id,
    packId: version.pack_id,
    versionNumber: version.version_number,
    status: version.status,
    statusReason: version.status_reason,
    effectiveFrom: version.effective_from,
    effectiveTo: version.effective_to,
    changeSummary: version.change_summary,
    parameterRevision: version.parameter_revision,
    contentDigest: version.content_digest,
    proposedBy: version.proposed_by,
    submittedBy: version.submitted_by,
    submittedAt: version.submitted_at,
    approvedBy: version.approved_by,
    approvedAt: version.approved_at,
    parameters,
  }));

export type RegulatoryPackVersionDetail = z.output<typeof regulatoryPackVersionDetailSchema>;

const citedValueSchema = z
  .object({
    value_type: z.string(),
    value: z.unknown(),
    source_citation: z.string(),
  })
  .transform((side) => ({
    valueType: side.value_type,
    value: side.value,
    sourceCitation: side.source_citation,
  }));

/** One key that differs between a version and its baseline. */
export const packDifferenceSchema = z
  .object({
    parameter_key: z.string().min(1),
    kind: z.enum(['ADDED', 'REMOVED', 'CHANGED']),
    before: citedValueSchema.nullable(),
    after: citedValueSchema.nullable(),
  })
  .transform((difference) => ({
    key: difference.parameter_key,
    kind: difference.kind,
    before: difference.before,
    after: difference.after,
  }));

export type PackDifference = z.output<typeof packDifferenceSchema>;

/** The keys that differ, sorted by key by the platform; `againstVersionId` is null for a first version. */
export const regulatoryPackVersionDiffSchema = z
  .object({
    version_id: uuidSchema,
    against_version_id: uuidSchema.nullable(),
    differences: z.array(packDifferenceSchema),
  })
  .transform((diff) => ({
    versionId: diff.version_id,
    againstVersionId: diff.against_version_id,
    differences: diff.differences,
  }));

export type RegulatoryPackVersionDiff = z.output<typeof regulatoryPackVersionDiffSchema>;
