import { describe, expect, it } from 'vitest';
import { milestoneText } from './buildup-rules';
import { parseShareArrearsQuery, shareArrearsApiPath } from './buildup-query';

const BRANCH = '1b000000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000004';
const parse = (query: string) => parseShareArrearsQuery(new URLSearchParams(query));

describe('members behind on shares', () => {
  it('sends the branch, the place in the list and the size', () => {
    expect(
      shareArrearsApiPath(parse(`branch_id=${BRANCH}&cursor=${MEMBER}&trail=[""]&size=50`)),
    ).toBe(`/api/v1/share-buildup-arrears?branch_id=${BRANCH}&cursor=${MEMBER}&size=50`);
    expect(shareArrearsApiPath(parse(''))).toBe('/api/v1/share-buildup-arrears?size=20');
  });

  it('starts again from the first page where the place cannot be read', () => {
    expect(parse('cursor=nonsense')).toMatchObject({ cursor: null, malformed: true });
    expect(parse(`cursor=${MEMBER}&trail=nonsense`)).toMatchObject({
      cursor: null,
      malformed: true,
    });
    expect(parse('branch_id=nonsense')).toMatchObject({ branchId: null, malformed: false });
  });

  it('says which part was due', () => {
    expect(milestoneText({ milestone: 'INITIAL' })).toBe('The first part');
    expect(milestoneText({ milestone: 'FULL' })).toBe('The full minimum');
    expect(milestoneText({ milestone: 'LATER' })).toBe('An amount due');
  });
});
