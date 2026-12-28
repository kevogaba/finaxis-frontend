import { expect, it } from 'vitest';
import { cyclesApi, listLinesApi, parseCycleQuery, parseListLineQuery } from './cycle-query';

const EMPLOYER = '2a000000-0000-4000-8000-000000000001';

it('sends the filters the platform takes, and drops the rest', () => {
  const query = parseCycleQuery(
    new URLSearchParams({ employer_id: EMPLOYER, status: 'SCHEDULED', page: '2' }),
  );
  expect(cyclesApi(query)).toBe(
    `/api/v1/checkoff-cycles?employer_id=${EMPLOYER}&status=SCHEDULED&page=2&size=20`,
  );
  expect(parseCycleQuery(new URLSearchParams({ employer_id: 'x', status: 'NEW' }))).toEqual({
    page: 0,
    size: 20,
  });
});

it('reads who is on the list, or who was left out', () => {
  expect(listLinesApi('c1', parseListLineQuery(new URLSearchParams()))).toBe(
    '/api/v1/checkoff-cycles/c1/lines?excluded=false&page=0&size=20',
  );
  expect(listLinesApi('c1', parseListLineQuery(new URLSearchParams({ show: 'left_out' })))).toBe(
    '/api/v1/checkoff-cycles/c1/lines?excluded=true&page=0&size=20',
  );
});
