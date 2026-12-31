import { describe, expect, it } from 'vitest';
import { branchCursorPath, parseBranchCursorQuery } from './branch-cursor-query';

const BRANCH = '1b000000-0000-4000-8000-000000000001';
const MEMBER = '1e000000-0000-4000-8000-000000000004';
const PATH = '/api/v1/share-buildup-arrears';
const parse = (query: string) => parseBranchCursorQuery(new URLSearchParams(query));

describe('a list by branch and cursor', () => {
  it('sends the branch, the place in the list and the size', () => {
    expect(
      branchCursorPath(PATH, parse(`branch_id=${BRANCH}&cursor=${MEMBER}&trail=[""]&size=50`)),
    ).toBe(`${PATH}?branch_id=${BRANCH}&cursor=${MEMBER}&size=50`);
    expect(branchCursorPath(PATH, parse(''))).toBe(`${PATH}?size=20`);
  });

  it('starts again from the first page where the place cannot be read', () => {
    expect(parse('cursor=nonsense')).toMatchObject({ cursor: null, malformed: true });
    expect(parse(`cursor=${MEMBER}&trail=nonsense`)).toMatchObject({
      cursor: null,
      malformed: true,
    });
    expect(parse('branch_id=nonsense')).toMatchObject({ branchId: null, malformed: false });
  });
});
