import { describe, expect, it } from 'vitest';
import {
  bindingDecision,
  BINDING_STATUS_LABELS,
  canDecideBinding,
  canRequestBinding,
  INSTITUTION_APPROVAL_NOTE,
  institutionZone,
  isOperatingStatus,
  isSeedActor,
  packLabel,
  personLabel,
  REQUESTER_NOTE,
  SEED_APPROVER_ID,
  SEED_AUTHOR_ID,
} from './binding-rules';
import type { RegulatoryBinding } from './binding-contract';

const CALLER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const holder = (...permissions: string[]) => ({ permissions });
const REQUEST = holder('regulatory_binding.request', 'regulatory_pack.view');
const APPROVE = holder('regulatory_binding.approve', 'regulatory_pack.view');

const pending = (requestedBy: string): RegulatoryBinding => ({
  id: '33333333-3333-4333-8333-333333333333',
  organisationId: '22222222-2222-4222-8222-222222222222',
  packId: '44444444-4444-4444-8444-444444444444',
  regulatoryPackCode: 'KE-SASRA-NWDT',
  status: 'PENDING_APPROVAL',
  effectiveFrom: null,
  effectiveTo: null,
  requestedBy,
  requestedAt: '2026-12-22T09:00:00+03:00',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
});

describe('canRequestBinding', () => {
  it('needs the request code and the pack view, on an operating institution', () => {
    expect(canRequestBinding('ACTIVE', REQUEST)).toBe(true);
    expect(canRequestBinding('SUSPENDED', REQUEST)).toBe(true);
  });

  it('is refused for a status that is not operating, and without both codes', () => {
    expect(canRequestBinding('DRAFT', REQUEST)).toBe(false);
    expect(canRequestBinding('PENDING_APPROVAL', REQUEST)).toBe(false);
    expect(canRequestBinding('ACTIVE', holder('regulatory_binding.request'))).toBe(false);
    expect(canRequestBinding('ACTIVE', holder('regulatory_pack.view'))).toBe(false);
  });
});

describe('canDecideBinding', () => {
  it('needs the approve code and the pack view', () => {
    expect(canDecideBinding(APPROVE)).toBe(true);
    expect(canDecideBinding(holder('regulatory_binding.approve'))).toBe(false);
    expect(canDecideBinding(REQUEST)).toBe(false);
  });
});

describe('bindingDecision', () => {
  it('is open to a checker other than the requester', () => {
    for (const status of ['ACTIVE', 'SUSPENDED']) {
      expect(bindingDecision(pending(OTHER), CALLER, APPROVE, status)).toEqual({
        open: true,
        note: null,
      });
    }
  });

  it('is closed to the requester, saying someone else must decide', () => {
    expect(bindingDecision(pending(CALLER), CALLER, APPROVE, 'ACTIVE')).toEqual({
      open: false,
      note: REQUESTER_NOTE,
    });
  });

  it('is closed for an institution that is not operating, whose own approval settles it', () => {
    for (const status of ['DRAFT', 'PENDING_APPROVAL']) {
      expect(bindingDecision(pending(OTHER), CALLER, APPROVE, status)).toEqual({
        open: false,
        note: INSTITUTION_APPROVAL_NOTE,
      });
    }
  });

  it('is closed, with nothing said, without the approve code or a decision to make', () => {
    const closed = { open: false, note: null };
    expect(bindingDecision(pending(OTHER), CALLER, REQUEST, 'ACTIVE')).toEqual(closed);
    expect(bindingDecision(pending(CALLER), CALLER, REQUEST, 'ACTIVE')).toEqual(closed);
    expect(
      bindingDecision({ ...pending(OTHER), status: 'ACTIVE' }, CALLER, APPROVE, 'ACTIVE'),
    ).toEqual(closed);
  });
});

describe('labels and statuses', () => {
  it('names every status, with ACTIVE as "Approved" and ENDED as "Replaced"', () => {
    expect(BINDING_STATUS_LABELS.PENDING_APPROVAL).toBe('Pending approval');
    expect(BINDING_STATUS_LABELS.ACTIVE).toBe('Approved');
    expect(BINDING_STATUS_LABELS.ENDED).toBe('Replaced');
  });

  it('treats ACTIVE and SUSPENDED as operating', () => {
    expect(isOperatingStatus('ACTIVE')).toBe(true);
    expect(isOperatingStatus('SUSPENDED')).toBe(true);
    expect(isOperatingStatus('CLOSED')).toBe(false);
  });
});

describe('personLabel', () => {
  const names = new Map([[OTHER, 'Wanjiku Kamau']]);

  it('names the caller "You", another person by name, a stranger "Unnamed person", and no one as a dash', () => {
    expect(personLabel(CALLER, CALLER, names)).toBe('You');
    expect(personLabel(OTHER, CALLER, names)).toBe('Wanjiku Kamau');
    expect(personLabel('55555555-5555-4555-8555-555555555555', CALLER, names)).toBe(
      'Unnamed person',
    );
    expect(personLabel(null, CALLER, names)).toBe('—');
  });

  it('labels the migration sentinels by their seed role, never by a name or an id fragment', () => {
    expect(personLabel(SEED_AUTHOR_ID, CALLER, new Map())).toBe('Platform seed (author)');
    expect(personLabel(SEED_APPROVER_ID, CALLER, new Map())).toBe('Platform seed (approver)');
    expect(isSeedActor(SEED_AUTHOR_ID)).toBe(true);
    expect(isSeedActor(OTHER)).toBe(false);
  });
});

describe('institutionZone', () => {
  it('keeps a zone Intl accepts, and falls back to UTC for one it refuses', () => {
    expect(institutionZone('Africa/Nairobi')).toBe('Africa/Nairobi');
    expect(institutionZone('UTC+3')).toBe('UTC');
  });
});

describe('packLabel', () => {
  it('shows the name with the code, and the code alone when the name is not known', () => {
    const names = new Map([['KE-SASRA-DT', 'Kenya deposit-taking']]);
    expect(packLabel('KE-SASRA-DT', names)).toBe('Kenya deposit-taking (KE-SASRA-DT)');
    expect(packLabel('KE-SASRA-NWDT', names)).toBe('KE-SASRA-NWDT');
  });
});
