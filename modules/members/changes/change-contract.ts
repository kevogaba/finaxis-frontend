import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { upkeepReadinessSchema } from '../applications/readiness-contract';
import { addressSchema, personSchema } from '../record/member-record-contract';

/**
 * A change to an admitted member, which a second person approves (platform #545, #808, ADR 0062
 * P12). Every enum stays a plain string, as the record's do. Values come masked, but for the new
 * side to who proposed it, while it waits.
 */
const summaryShape = {
  id: uuidSchema,
  member_id: uuidSchema,
  sections: z.array(z.string()),
  status: z.string(),
  proposed_by: uuidSchema,
  proposed_at: instantSchema,
  row_version: z.number().int(),
};

const summarySchema = z
  .object({
    ...summaryShape,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
  })
  .transform((change) => ({
    id: change.id,
    memberId: change.member_id,
    sections: change.sections,
    status: change.status,
    proposedBy: change.proposed_by,
    proposedAt: change.proposed_at,
    decidedBy: change.decided_by,
    decidedAt: change.decided_at,
    rowVersion: change.row_version,
  }));

export type ChangeSummary = z.output<typeof summarySchema>;

export const changePageSchema = pageSchema(summarySchema);

const queuedSchema = z
  .object({ ...summaryShape, member_number: z.string().nullable(), display_name: z.string() })
  .transform((change) => ({
    id: change.id,
    memberId: change.member_id,
    memberNumber: change.member_number,
    displayName: change.display_name,
    sections: change.sections,
    status: change.status,
    proposedBy: change.proposed_by,
    proposedAt: change.proposed_at,
    rowVersion: change.row_version,
  }));

export type QueuedChange = z.output<typeof queuedSchema>;

export const queuedChangePageSchema = pageSchema(queuedSchema);

/** One section: what the member had, and what they are to have. */
const sidesOf = <S extends z.ZodType>(side: S) =>
  z
    .object({ old: side, new: side, changed_fields: z.array(z.string()) })
    .transform(({ changed_fields: changedFields, ...sides }) => ({ ...sides, changedFields }));

/** Codes and names are `null` for a branch the reader may not view. */
const homeBranchSchema = z
  .object({
    old: uuidSchema,
    new: uuidSchema,
    old_branch_name: z.string().nullable(),
    new_branch_name: z.string().nullable(),
  })
  .transform((move) => ({
    old: move.old,
    new: move.new,
    oldName: move.old_branch_name,
    newName: move.new_branch_name,
  }));

const identifierSchema = z
  .object({
    identifier_type: z.string(),
    value: z.string(),
    expires_on: businessDateSchema.nullable(),
    changed: z.boolean(),
  })
  .transform((identifier) => ({
    type: identifier.identifier_type,
    value: identifier.value,
    expiresOn: identifier.expires_on,
    changed: identifier.changed,
  }));

const partySchema = z
  .object({
    relation_kind: z.string(),
    full_name: z.string(),
    relationship: z.string(),
    contact: z.string().nullable(),
    allocation_percent: z.string().nullable(),
    date_of_birth: businessDateSchema.nullable(),
    guardian_name: z.string().nullable(),
    guardian_contact: z.string().nullable(),
    identification_type: z.string().nullable(),
    identification_number: z.string().nullable(),
    changed: z.boolean(),
  })
  .transform((party) => ({
    kind: party.relation_kind,
    fullName: party.full_name,
    relationship: party.relationship,
    contact: party.contact,
    allocationPercent: party.allocation_percent,
    dateOfBirth: party.date_of_birth,
    guardianName: party.guardian_name,
    guardianContact: party.guardian_contact,
    identificationType: party.identification_type,
    identificationNumber: party.identification_number,
    changed: party.changed,
  }));

export type ChangedParty = z.output<typeof partySchema>;

const employmentSchema = z
  .object({
    employer_id: uuidSchema,
    employer_name: z.string().nullable(),
    payroll_number: z.string().nullable(),
    from_date: businessDateSchema,
    to_date: businessDateSchema.nullable(),
    changed: z.boolean(),
  })
  .transform((employment) => ({
    employerId: employment.employer_id,
    employerName: employment.employer_name,
    payrollNumber: employment.payroll_number,
    fromDate: employment.from_date,
    toDate: employment.to_date,
    changed: employment.changed,
  }));

export type ChangedEmployment = z.output<typeof employmentSchema>;

const mandateSchema = z
  .object({
    mandate_rule: z.string().nullable(),
    signatories: z.array(
      z
        .object({
          member_id: uuidSchema,
          role: z.string(),
          changed: z.boolean(),
          member_number: z.string().nullable(),
          display_name: z.string().nullable(),
        })
        .transform((signatory) => ({
          memberId: signatory.member_id,
          role: signatory.role,
          changed: signatory.changed,
          memberNumber: signatory.member_number,
          displayName: signatory.display_name,
        })),
    ),
  })
  .transform((side) => ({ mandateRule: side.mandate_rule, signatories: side.signatories }));

/** The sections a change does not touch are `null`. */
const valuesSchema = z
  .object({
    home_branch: homeBranchSchema.nullable(),
    identity: sidesOf(
      z.object({ name: z.string().nullable(), person: personSchema.nullable() }),
    ).nullable(),
    addresses: sidesOf(
      z.array(z.object({ address: addressSchema, changed: z.boolean() })),
    ).nullable(),
    language: sidesOf(z.string()).nullable(),
    identifiers: sidesOf(z.array(identifierSchema)).nullable(),
    related_parties: sidesOf(z.array(partySchema)).nullable(),
    employments: sidesOf(z.array(employmentSchema)).nullable(),
    signatories: sidesOf(mandateSchema).nullable(),
  })
  .transform((values) => ({
    homeBranch: values.home_branch,
    identity: values.identity,
    addresses: values.addresses,
    language: values.language,
    identifiers: values.identifiers,
    relatedParties: values.related_parties,
    employments: values.employments,
    signatories: values.signatories,
  }));

export type ChangeValues = z.output<typeof valuesSchema>;

const fileShape = {
  id: uuidSchema,
  document_type: z.string(),
  expires_on: businessDateSchema.nullable(),
  uploaded_at: instantSchema,
};
const replacedSchema = z.object(fileShape).transform((file) => ({
  id: file.id,
  type: file.document_type,
  expiresOn: file.expires_on,
  uploadedAt: file.uploaded_at,
}));

const fileSchema = z
  .object({ ...fileShape, replaces: z.array(replacedSchema) })
  .transform((file) => ({
    id: file.id,
    type: file.document_type,
    expiresOn: file.expires_on,
    uploadedAt: file.uploaded_at,
    replaces: file.replaces,
  }));

export type ChangeFile = z.output<typeof fileSchema>;

export const changeSchema = z
  .intersection(
    summarySchema,
    z
      .object({
        decision_reason: z.string().nullable(),
        /** `null` once the member's details are erased. */
        values: valuesSchema.nullable(),
        documents: z.array(fileSchema),
        /** `null` once decided, and absent from a platform that doesn't say. */
        readiness: upkeepReadinessSchema.nullish(),
      })
      .transform((detail) => ({
        decisionReason: detail.decision_reason,
        values: detail.values,
        documents: detail.documents,
        readiness: detail.readiness ?? null,
      })),
  )
  .transform((change) => change);

export type MemberChange = z.output<typeof changeSchema>;
