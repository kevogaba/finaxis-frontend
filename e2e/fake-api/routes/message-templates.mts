import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requirePlatformContext,
  requireTenantContext,
} from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeMessageTemplate, RunState } from '../state.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { supportedLanguages } from './regulatory-profile.mts';

/**
 * The texts of the messages to applicants and members (platform #536, V80,
 * `NotificationTemplateController`): the platform's, read by every institution, and an institution's
 * own beside them. Mirrors the platform's answers and check order.
 */

const VIEW = 'notification_template.view';
const MANAGE = 'notification_template.manage';
const MANAGE_DEFAULTS = 'notification_default_template.manage';
const PATH = '/api/v1/tenant/notification-templates';
const PLATFORM_PATH = '/api/v1/platform/notification-templates';
const SEEDED_AT = '2026-06-01T08:00:00Z';

/** `V80`'s wording: event, language, email subject and sentence. */
const WORDING: readonly (readonly [string, string, string | null, string])[] = [
  [
    'member.application.submitted',
    'en',
    'Membership application received',
    'We have received your membership application.',
  ],
  [
    'member.application.submitted',
    'sw',
    'Maombi ya uanachama yamepokelewa',
    'Tumepokea maombi yako ya uanachama.',
  ],
  [
    'member.application.returned',
    'en',
    'Membership application returned',
    'Your membership application has been returned for correction. Please contact our office.',
  ],
  [
    'member.application.returned',
    'sw',
    'Maombi ya uanachama yamerudishwa',
    'Maombi yako ya uanachama yamerudishwa kwa marekebisho. Tafadhali wasiliana na ofisi yetu.',
  ],
  [
    'member.application.rejected',
    'en',
    'Your membership application',
    'Your membership application was not accepted. Please contact our office.',
  ],
  [
    'member.application.rejected',
    'sw',
    'Maombi yako ya uanachama',
    'Maombi yako ya uanachama hayakukubaliwa. Tafadhali wasiliana na ofisi yetu.',
  ],
  [
    'member.application.approved',
    'en',
    'Membership application approved',
    'Your membership application has been approved. We will let you know when your admission is complete.',
  ],
  [
    'member.application.approved',
    'sw',
    'Maombi ya uanachama yameidhinishwa',
    'Maombi yako ya uanachama yameidhinishwa. Tutakujulisha usajili wako ukikamilika.',
  ],
  [
    'member.admitted',
    'en',
    'Welcome, you are now a member',
    'Welcome. You are now a member. Your member number is {member_number}.',
  ],
  [
    'member.admitted',
    'sw',
    'Karibu, sasa wewe ni mwanachama',
    'Karibu. Sasa wewe ni mwanachama. Namba yako ya uanachama ni {member_number}.',
  ],
  [
    'member.kyc.due',
    'en',
    'Please update your membership records',
    'Please update your membership records by {due_date}. Visit or contact our office. Member number: {member_number}.',
  ],
  [
    'member.kyc.due',
    'sw',
    'Tafadhali sasisha taarifa zako za uanachama',
    'Tafadhali sasisha taarifa zako za uanachama kufikia tarehe {due_date}. Fika au wasiliana na ofisi yetu. Namba ya uanachama: {member_number}.',
  ],
  [
    'member.kyc.expired',
    'en',
    'Your membership records are out of date',
    'Your membership records are out of date. Please contact our office to update them. Member number: {member_number}.',
  ],
  [
    'member.kyc.expired',
    'sw',
    'Taarifa zako za uanachama zimepitwa na wakati',
    'Taarifa zako za uanachama zimepitwa na wakati. Tafadhali wasiliana na ofisi yetu ili kuzisasisha. Namba ya uanachama: {member_number}.',
  ],
  [
    'member.suspended',
    'en',
    'Your membership has been suspended',
    'Your membership ({member_number}) has been suspended. Please contact our office.',
  ],
  [
    'member.suspended',
    'sw',
    'Uanachama wako umesimamishwa',
    'Uanachama wako ({member_number}) umesimamishwa. Tafadhali wasiliana na ofisi yetu.',
  ],
  [
    'member.dormant',
    'en',
    'Your membership is dormant',
    'Your membership ({member_number}) is now dormant. Please contact our office to reactivate it.',
  ],
  [
    'member.dormant',
    'sw',
    'Uanachama wako umekuwa tuli',
    'Uanachama wako ({member_number}) umekuwa tuli. Tafadhali wasiliana na ofisi yetu ili kuuhuisha.',
  ],
  [
    'member.exit.requested',
    'en',
    'Request to end membership received',
    'A request to end membership {member_number} has been received. If you have questions, please contact our office.',
  ],
  [
    'member.exit.requested',
    'sw',
    'Ombi la kusitisha uanachama limepokelewa',
    'Ombi la kusitisha uanachama namba {member_number} limepokelewa. Ukiwa na swali, tafadhali wasiliana na ofisi yetu.',
  ],
  [
    'member.exited',
    'en',
    'Membership ended',
    'Membership {member_number} has ended. If you have questions, please contact our office.',
  ],
  [
    'member.exited',
    'sw',
    'Uanachama umekoma',
    'Uanachama namba {member_number} umekoma. Ukiwa na swali, tafadhali wasiliana na ofisi yetu.',
  ],
  [
    'member.deceased.nominee',
    'en',
    'About the membership of {member_name}',
    'We are sorry for your loss. Our records at {society_name} name you in connection with the membership of {member_name}. Please contact our office.',
  ],
  [
    'member.deceased.nominee',
    'sw',
    'Kuhusu uanachama wa {member_name}',
    'Pole kwa msiba. Kumbukumbu zetu katika {society_name} zinakutaja kuhusiana na uanachama wa {member_name}. Tafadhali wasiliana na ofisi yetu.',
  ],
  [
    'member.acknowledgement.requested',
    'en',
    null,
    'Your confirmation code is {code}. Give it to our officer only if you agree to the request.',
  ],
  [
    'member.acknowledgement.requested',
    'sw',
    null,
    'Namba yako ya uthibitisho ni {code}. Mpe afisa wetu tu ikiwa unakubali ombi hilo.',
  ],
  [
    'member.contact.changed',
    'en',
    null,
    'The contact details of your membership ({member_number}) have been changed. If you did not ask for this, contact our office.',
  ],
  [
    'member.contact.changed',
    'sw',
    null,
    'Mawasiliano ya uanachama wako ({member_number}) yamebadilishwa. Kama hukuomba mabadiliko haya, wasiliana na ofisi yetu.',
  ],
  [
    'member.shares.overdue',
    'en',
    'Your member shares',
    'Your payment for member shares is behind. Please contact our office. Member number: {member_number}.',
  ],
  [
    'member.shares.overdue',
    'sw',
    'Hisa zako za uanachama',
    'Malipo ya hisa zako za uanachama yamechelewa. Tafadhali wasiliana na ofisi yetu. Namba ya uanachama: {member_number}.',
  ],
];

const CODE_EVENT = 'member.acknowledgement.requested';

/** `NotificationEvent`: what each event's text may hold beside the two names. */
const MORE_PLACEHOLDERS: Record<string, readonly string[]> = {
  'member.admitted': ['member_number'],
  'member.kyc.due': ['member_number', 'due_date'],
  'member.kyc.expired': ['member_number'],
  'member.suspended': ['member_number'],
  'member.dormant': ['member_number'],
  'member.exit.requested': ['member_number'],
  'member.exited': ['member_number'],
  'member.contact.changed': ['member_number'],
  'member.shares.overdue': ['member_number'],
  [CODE_EVENT]: ['code'],
};

const placeholdersOf = (eventCode: string) => [
  'member_name',
  'society_name',
  ...(MORE_PLACEHOLDERS[eventCode] ?? []),
];

const seededId = (index: number) =>
  `1c000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;

/** The platform's texts: an SMS and an email each, or an SMS alone where there is no subject. */
function platformTemplates(): FakeMessageTemplate[] {
  const texts = WORDING.flatMap(([eventCode, language, subject, sentence]) => {
    const greeting = language === 'sw' ? 'Ndugu' : 'Dear';
    const sms = {
      channel: 'SMS' as const,
      subject: null,
      body: `{society_name}: ${greeting} {member_name}. ${sentence}`,
    };
    const email = {
      channel: 'EMAIL' as const,
      subject,
      body: `${greeting} {member_name},\n\n${sentence}\n\n{society_name}`,
    };
    return (subject === null ? [sms] : [sms, email]).map((text) => ({
      eventCode,
      language,
      ...text,
    }));
  });
  return texts.map((text, index) => ({
    id: seededId(index),
    organisationId: null,
    active: true,
    updatedAt: SEEDED_AT,
    rowVersion: 0,
    ...text,
  }));
}

const SEEDED = platformTemplates();

/** The platform's texts, with those this run has rewritten in their place. */
const defaultsOf = (state: RunState) =>
  SEEDED.map(
    (seeded) => state.defaultMessageTemplates?.find(({ id }) => id === seeded.id) ?? seeded,
  );

const wire = (template: FakeMessageTemplate) => ({
  id: template.id,
  event_code: template.eventCode,
  channel: template.channel,
  language: template.language,
  subject: template.subject,
  body: template.body,
  active: template.active,
  scope: template.organisationId === null ? 'PLATFORM' : 'TENANT',
  updated_at: template.updatedAt,
  row_version: template.rowVersion,
  placeholders: placeholdersOf(template.eventCode),
  required_placeholders: template.eventCode === CODE_EVENT ? ['code'] : [],
});

const ownOf = (state: RunState, organisationId: string) =>
  (state.messageTemplates ?? []).filter((template) => template.organisationId === organisationId);

const keyOf = (template: Pick<FakeMessageTemplate, 'eventCode' | 'channel' | 'language'>) =>
  [template.eventCode, template.channel, template.language].join(' ');

/** By event, channel and language, as the platform orders each half of the list. */
const inOrder = (templates: readonly FakeMessageTemplate[]) =>
  Array.from(templates).sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1));

function filteredBy(context: RouteContext): (template: FakeMessageTemplate) => boolean {
  const event = context.query.get('event_code');
  const channel = context.query.get('channel');
  const language = context.query.get('language');
  if (channel !== null && channel !== 'SMS' && channel !== 'EMAIL') {
    throw problem(400, 'invalid_parameter', "Invalid value for parameter 'channel'.");
  }
  return (template) =>
    (event === null || template.eventCode === event) &&
    (channel === null || template.channel === channel) &&
    (language === null || template.language === language);
}

function list(context: RouteContext): void {
  const access = requireContext(context);
  const matches = filteredBy(context);
  requireTenantContext(access);
  requirePermission(access, VIEW);
  const rows = [
    ...inOrder(ownOf(access.state, access.organisation.id)),
    ...inOrder(defaultsOf(access.state)),
  ];
  sendJson(context.res, 200, pageOf(rows.filter(matches).map(wire), context.query));
}

/** `GET /platform/notification-templates` (#808): the platform's texts alone. */
function listDefaults(context: RouteContext): void {
  const access = requireContext(context);
  const matches = filteredBy(context);
  requireAuthority(access, [VIEW]);
  requirePlatformContext(access);
  const rows = inOrder(defaultsOf(access.state)).filter(matches);
  sendJson(context.res, 200, pageOf(rows.map(wire), context.query));
}

const refuse = (code: string) =>
  problem(422, `notification.template_${code}`, 'The template is not admissible.');

/** `isText`: something written, bounded in code points, with no control character but a line feed. */
const isText = (value: string, limit: number) =>
  value.trim() !== '' &&
  Array.from(value).length <= limit &&
  !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(value);

function requireValid(eventCode: string, email: boolean, subject: string | null, body: string) {
  const line = subject !== null && isText(subject, 200) && !/[\n\u2028\u2029]/.test(subject);
  if (email ? !line : subject !== null) throw refuse('subject_invalid');
  if (!isText(body, email ? 4000 : 480)) throw refuse('body_invalid');
  const allowed = placeholdersOf(eventCode);
  const usesOnly = (text: string) =>
    !/[{}]/.test(
      text.replace(/\{([a-z_]+)\}/g, (whole, name: string) =>
        allowed.includes(name) ? '' : whole,
      ),
    );
  const coded = eventCode !== CODE_EVENT || body.includes('{code}');
  if (!usesOnly(subject ?? '') || !usesOnly(body) || !coded) throw refuse('placeholder_invalid');
}

/** `PUT .../{event_code}/{channel}/{language}`: the institution's text, whole. A version is checked when it is
 * sent, and without one whatever is stored is replaced. */
async function put(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const raw = await readBody(context.req);
  const fields = objectBody(raw, ['subject', 'body', 'active', 'row_version']);
  const subject = stringField(fields, 'subject', { required: false });
  const version = fields.row_version ?? null;
  const body = stringField(fields, 'body', { required: false }) ?? '';
  if (
    typeof fields.active !== 'boolean' ||
    (version !== null && (!Number.isInteger(version) || Number(version) < 0)) ||
    body.trim() === '' ||
    body.length > 4000 ||
    (subject ?? '').length > 200
  ) {
    throw problem(400, 'validation_failed', 'Validation failed.');
  }
  const active = fields.active;
  requireAuthority(access, [MANAGE]);
  requireTenantContext(access);
  requirePermission(access, MANAGE);
  sendIdempotent(context, raw, () => {
    const { event_code: eventCode = '', channel = '', language = '' } = context.params;
    const known = SEEDED.find(
      (template) => template.eventCode === eventCode && template.channel === channel,
    );
    if (!known) throw problem(404, 'resource_not_found', 'The requested resource was not found.');
    const organisationId = access.organisation.id;
    const own = ownOf(access.state, organisationId).find(
      (template) => keyOf(template) === [eventCode, channel, language].join(' '),
    );
    if (active || !own) {
      if (businessDateOf(access.state, organisationId) === null) {
        throw problem(409, 'notification.business_date_missing', 'No business date.');
      }
      if (!supportedLanguages(access.state).includes(language))
        throw refuse('language_unsupported');
    }
    requireValid(eventCode, known.channel === 'EMAIL', subject, body);
    if (version !== null && own?.rowVersion !== version) {
      throw problem(409, 'notification.template_stale', 'The template changed since it was read.');
    }
    if (own?.subject === subject && own.body === body && own.active === active) return wire(own);
    const saved: FakeMessageTemplate = {
      id: own?.id ?? randomUUID(),
      organisationId,
      eventCode,
      channel: known.channel,
      language,
      subject,
      body,
      active,
      updatedAt: new Date().toISOString(),
      rowVersion: own ? own.rowVersion + 1 : 0,
    };
    access.state.messageTemplates = [
      ...(access.state.messageTemplates ?? []).filter((template) => template !== own),
      saved,
    ];
    recordAuditEvent(access.state, access, {
      entityType: 'NOTIFICATION_TEMPLATE',
      entityId: saved.id,
      action: 'notification_template.manage',
      reason: null,
      severity: 'HIGH',
    });
    return wire(saved);
  });
}

/** `PUT /platform/notification-templates/{event_code}/{channel}/{language}`: a default's text, at the
 * version it was read. One that changes nothing records nothing. */
async function putDefault(context: RouteContext): Promise<void> {
  const access = requireContext(context);
  const raw = await readBody(context.req);
  const fields = objectBody(raw, ['subject', 'body', 'row_version']);
  const subject = stringField(fields, 'subject', { required: false });
  const version = fields.row_version;
  const body = stringField(fields, 'body', { required: false }) ?? '';
  if (
    !Number.isInteger(version) ||
    Number(version) < 0 ||
    body.trim() === '' ||
    body.length > 4000 ||
    (subject ?? '').length > 200
  ) {
    throw problem(400, 'validation_failed', 'Validation failed.');
  }
  requireAuthority(access, [MANAGE_DEFAULTS]);
  requirePlatformContext(access);
  requirePermission(access, MANAGE_DEFAULTS);
  sendIdempotent(context, raw, () => {
    const { event_code: eventCode = '', channel = '', language = '' } = context.params;
    const before = defaultsOf(access.state).find(
      (template) => keyOf(template) === [eventCode, channel, language].join(' '),
    );
    if (!before) throw problem(404, 'resource_not_found', 'The requested resource was not found.');
    if (before.rowVersion !== version) {
      throw problem(409, 'notification.template_stale', 'The template changed since it was read.');
    }
    requireValid(eventCode, before.channel === 'EMAIL', subject, body);
    if (before.subject === subject && before.body === body) return wire(before);
    const after: FakeMessageTemplate = {
      ...before,
      subject,
      body,
      updatedAt: new Date().toISOString(),
      rowVersion: before.rowVersion + 1,
    };
    access.state.defaultMessageTemplates = [
      ...(access.state.defaultMessageTemplates ?? []).filter(({ id }) => id !== after.id),
      after,
    ];
    recordAuditEvent(access.state, access, {
      entityType: 'NOTIFICATION_TEMPLATE',
      entityId: after.id,
      action: 'notification_default_template.manage',
      reason: null,
      severity: 'HIGH',
    });
    return wire(after);
  });
}

export const messageTemplateRoutes: readonly Route[] = [
  route('GET', PATH, list),
  route('PUT', `${PATH}/:event_code/:channel/:language`, put),
  route('GET', PLATFORM_PATH, listDefaults),
  route('PUT', `${PLATFORM_PATH}/:event_code/:channel/:language`, putDefault),
];
