import { describe, expect, it } from 'vitest';
import type { Consent } from './consent-contract';
import { consentStanding, consentSubject, endsConsent, purposeLabel } from './consent-rules';

const entry = (
  purpose: string,
  channel: string | null,
  granted: boolean,
  recordedAt: string,
): Consent => ({
  id: recordedAt,
  purpose,
  channel,
  granted,
  method: 'IN_PERSON',
  wording: 'v1',
  recordedAt,
  givenOn: null,
});
const EARLIER = '2026-09-01T08:00:00Z';
// The same day, with a fraction of a second: later, though it sorts before as text.
const LATER = '2026-09-01T08:00:00.5Z';

const marketing = (current: Consent[]) =>
  consentStanding(current)
    .filter(({ purpose }) => purpose === 'MARKETING')
    .map(({ channel, entry: deciding }) => [channel, deciding?.granted ?? null]);

describe('consentStanding', () => {
  it('has a line for everything that can be asked, asked or not', () => {
    expect(consentStanding([]).map(({ purpose, channel }) => [purpose, channel])).toEqual([
      ['PROCESSING', null],
      ['CREDIT_BUREAU', null],
      ['MARKETING', 'SMS'],
      ['MARKETING', 'EMAIL'],
    ]);
    expect(consentStanding([]).every((line) => line.entry === null)).toBe(true);
  });

  it('lets a later refusal of every channel end an older yes to one', () => {
    expect(
      marketing([entry('MARKETING', null, false, LATER), entry('MARKETING', 'SMS', true, EARLIER)]),
    ).toEqual([
      ['SMS', false],
      ['EMAIL', false],
    ]);
  });

  it('lets a later yes to one channel stand beside an older refusal of all', () => {
    expect(
      marketing([
        entry('MARKETING', null, false, EARLIER),
        entry('MARKETING', 'EMAIL', true, LATER),
      ]),
    ).toEqual([
      ['SMS', false],
      ['EMAIL', true],
    ]);
  });

  it('orders answers as the platform does: to the microsecond, then the newer id', () => {
    const refusedAfter = (granted: string, refused: string, id = refused) =>
      marketing([
        entry('MARKETING', 'SMS', true, granted),
        { ...entry('MARKETING', null, false, refused), id },
      ])[0];
    expect(refusedAfter('2026-09-01T08:00:00.1231Z', '2026-09-01T08:00:00.123900Z')).toEqual([
      'SMS',
      false,
    ]);
    expect(refusedAfter('2026-09-01T08:00:00.1239Z', '2026-09-01T08:00:00.123100Z')).toEqual([
      'SMS',
      true,
    ]);
    expect(refusedAfter(LATER, LATER, 'newer')).toEqual(['SMS', false]);
  });
});

it('says when a refusal ends a consent in force', () => {
  const standing = consentStanding([entry('MARKETING', 'SMS', true, EARLIER)]);
  expect(endsConsent(standing, 'MARKETING', 'SMS')).toBe(true);
  expect(endsConsent(standing, 'MARKETING', null)).toBe(true);
  expect(endsConsent(standing, 'MARKETING', 'EMAIL')).toBe(false);
  expect(endsConsent(standing, 'PROCESSING', null)).toBe(false);
});

it('names the channel for marketing alone', () => {
  expect(consentSubject({ purpose: 'MARKETING', channel: null })).toBe(
    'Marketing messages, every channel',
  );
  expect(consentSubject({ purpose: 'PROCESSING', channel: null })).toBe(
    'Keeping and using their details',
  );
  expect(purposeLabel('PROFILING')).toBe('Profiling');
});
