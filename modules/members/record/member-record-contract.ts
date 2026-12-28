import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { memberSummarySchema } from '../register/member-contract';

/**
 * One member's record, as the platform's three reads give it (#532, #537, #539). Every enum stays a
 * plain string, so a value the platform adds shows in words. Identity numbers and contacts come
 * masked unless the caller is the author of a draft; `masked` says which.
 */
export const personSchema = z
  .object({
    first_name: z.string(),
    middle_name: z.string().nullable(),
    last_name: z.string(),
    date_of_birth: businessDateSchema.nullable(),
    place_of_birth: z.string().nullable(),
    occupation: z.string().nullable(),
    gender: z.string().nullable(),
    marital_status: z.string().nullable(),
    nationality: z.string().nullable(),
  })
  .transform((person) => ({
    firstName: person.first_name,
    middleName: person.middle_name,
    lastName: person.last_name,
    dateOfBirth: person.date_of_birth,
    placeOfBirth: person.place_of_birth,
    occupation: person.occupation,
    gender: person.gender,
    maritalStatus: person.marital_status,
    nationality: person.nationality,
  }));

export type MemberPerson = z.output<typeof personSchema>;

export const addressSchema = z
  .object({
    address_type: z.string(),
    line1: z.string(),
    line2: z.string().nullable(),
    locality: z.string().nullable(),
    region: z.string().nullable(),
    postal_code: z.string().nullable(),
    country_code: z.string(),
  })
  .transform((address) => ({
    type: address.address_type,
    line1: address.line1,
    line2: address.line2,
    locality: address.locality,
    region: address.region,
    postalCode: address.postal_code,
    countryCode: address.country_code,
  }));

export type MemberAddress = z.output<typeof addressSchema>;

const detailsSchema = z
  .object({
    preferred_language: z.string(),
    /** `null` for a member who is not one person. */
    person: personSchema.nullable(),
    addresses: z.array(addressSchema),
    created_at: instantSchema,
    updated_at: instantSchema,
    /** Who started the application, and alone may change it. */
    created_by: uuidSchema.nullable(),
    /** Who submitted it last; `null` before that. */
    submitted_by: uuidSchema.nullable(),
    /** Why the application was last sent back, rejected or withdrawn; `null` once that is over. */
    status_reason: z.string().nullable(),
    /** The change that waits for a second person: at most one. */
    pending_change_id: uuidSchema.nullable(),
    /** The business date of admission; `null` before it. */
    admitted_on: businessDateSchema.nullable(),
    /** What waits, so the record reads it only then; absent where the platform doesn't say. */
    pending_status_request_id: uuidSchema.nullish(),
    open_exit_id: uuidSchema.nullish(),
    /** The import that brought the member in. */
    import_batch_id: uuidSchema.nullish(),
  })
  .transform((details) => ({
    preferredLanguage: details.preferred_language,
    person: details.person,
    addresses: details.addresses,
    createdAt: details.created_at,
    updatedAt: details.updated_at,
    createdBy: details.created_by,
    submittedBy: details.submitted_by,
    statusReason: details.status_reason,
    pendingChangeId: details.pending_change_id,
    admittedOn: details.admitted_on,
    pendingStatusRequestId: details.pending_status_request_id,
    openExitId: details.open_exit_id,
    importBatchId: details.import_batch_id,
  }));

export const memberRecordSchema = z
  .intersection(memberSummarySchema, detailsSchema)
  .transform((member) => member);

export type MemberRecord = z.output<typeof memberRecordSchema>;

const identifierSchema = z
  .object({
    id: uuidSchema,
    identifier_type: z.string(),
    value: z.string(),
    verification_status: z.string(),
    expires_on: businessDateSchema.nullable(),
  })
  .transform((identifier) => ({
    id: identifier.id,
    type: identifier.identifier_type,
    value: identifier.value,
    verificationStatus: identifier.verification_status,
    expiresOn: identifier.expires_on,
  }));

export type MemberIdentifier = z.output<typeof identifierSchema>;

export const memberIdentifiersSchema = z
  .object({
    member_id: uuidSchema,
    row_version: z.number().int(),
    masked: z.boolean(),
    identifiers: z.array(identifierSchema),
  })
  .transform((set) => ({
    memberId: set.member_id,
    rowVersion: set.row_version,
    masked: set.masked,
    identifiers: set.identifiers,
  }));

export type MemberIdentifiers = z.output<typeof memberIdentifiersSchema>;

const relatedPartySchema = z
  .object({
    id: uuidSchema,
    relation_kind: z.string(),
    full_name: z.string(),
    relationship: z.string(),
    contact: z.string().nullable(),
    /** A nominee's share of 100.00, as decimal text: never read as a float. */
    allocation_percent: z
      .string()
      .regex(/^\d{1,3}(\.\d{1,2})?$/)
      .nullable(),
    date_of_birth: businessDateSchema.nullable(),
    guardian_name: z.string().nullable(),
    guardian_contact: z.string().nullable(),
    identification_type: z.string().nullable(),
    identification_number: z.string().nullable(),
  })
  .transform((party) => ({
    id: party.id,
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
  }));

export type RelatedParty = z.output<typeof relatedPartySchema>;

export const memberRelatedPartiesSchema = z
  .object({
    member_id: uuidSchema,
    row_version: z.number().int(),
    masked: z.boolean(),
    related_parties: z.array(relatedPartySchema),
  })
  .transform((set) => ({
    memberId: set.member_id,
    rowVersion: set.row_version,
    masked: set.masked,
    parties: set.related_parties,
  }));

const employmentSchema = z
  .object({
    id: uuidSchema,
    employer_id: uuidSchema,
    employer_code: z.string(),
    /** The approved name today, not the one when this was recorded. */
    employer_name: z.string(),
    payroll_number: z.string().nullable(),
    from_date: businessDateSchema,
    /** The last day, included; `null` while it goes on. */
    to_date: businessDateSchema.nullable(),
  })
  .transform((employment) => ({
    id: employment.id,
    employerId: employment.employer_id,
    employerCode: employment.employer_code,
    employerName: employment.employer_name,
    payrollNumber: employment.payroll_number,
    fromDate: employment.from_date,
    toDate: employment.to_date,
  }));

export type Employment = z.output<typeof employmentSchema>;

export const memberEmploymentsSchema = z
  .object({
    member_id: uuidSchema,
    row_version: z.number().int(),
    masked: z.boolean(),
    employments: z.array(employmentSchema),
  })
  .transform((set) => ({
    memberId: set.member_id,
    rowVersion: set.row_version,
    masked: set.masked,
    employments: set.employments,
  }));

const transitionSchema = z
  .object({
    id: uuidSchema,
    transition: z.string(),
    from_status: z.string(),
    to_status: z.string(),
    occurred_at: instantSchema,
    /** `null` for a job's act. */
    actor_id: uuidSchema.nullable(),
    /** Of a return, a rejection or a withdrawal, until the member's details are erased. */
    reason: z.string().nullable(),
  })
  .transform((entry) => ({
    id: entry.id,
    transition: entry.transition,
    fromStatus: entry.from_status,
    toStatus: entry.to_status,
    occurredAt: entry.occurred_at,
    actorId: entry.actor_id,
    reason: entry.reason,
  }));

export type MemberTransition = z.output<typeof transitionSchema>;

export const memberTransitionsSchema = pageSchema(transitionSchema);
