import { z } from 'zod';
import { businessDateSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The tenant's regulatory profile (`GET /api/v1/tenant/regulatory-profile`, platform ADR 0060 W2,
 * W3, W7). A snake_case wire shape, transformed to the camelCase the page reads. Every date is the
 * platform's `dd-MM-yyyy`. A parameter's `value` is the version's stored JSON, so it stays unknown
 * until the view formats it; `value_type`, `regulator` and `licence_class` are open strings.
 */

const packSchema = z
  .object({
    code: z.string().min(1),
    name: z.string(),
    regulator: z.string(),
    licence_class: z.string(),
  })
  .transform((pack) => ({
    code: pack.code,
    name: pack.name,
    regulator: pack.regulator,
    licenceClass: pack.licence_class,
  }));

const versionSchema = z
  .object({
    id: uuidSchema,
    version_number: z.number().int(),
    effective_from: businessDateSchema,
    // Null while the version is open-ended; otherwise the last day it is in force.
    effective_to: businessDateSchema.nullable(),
  })
  .transform((version) => ({
    id: version.id,
    versionNumber: version.version_number,
    effectiveFrom: version.effective_from,
    effectiveTo: version.effective_to,
  }));

const parameterSchema = z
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

export const regulatoryProfileSchema = z
  .object({
    organisation_id: uuidSchema,
    business_date: businessDateSchema,
    market_code: z.string().min(1),
    pack: packSchema,
    version: versionSchema,
    supported_languages: z.array(z.string().min(1)),
    default_language: z.string().min(1),
    parameters: z.array(parameterSchema),
  })
  .transform((profile) => ({
    organisationId: profile.organisation_id,
    businessDate: profile.business_date,
    marketCode: profile.market_code,
    pack: profile.pack,
    version: profile.version,
    supportedLanguages: profile.supported_languages,
    defaultLanguage: profile.default_language,
    parameters: profile.parameters,
  }));

export type RegulatoryProfile = z.output<typeof regulatoryProfileSchema>;
export type RegulatoryParameter = RegulatoryProfile['parameters'][number];
