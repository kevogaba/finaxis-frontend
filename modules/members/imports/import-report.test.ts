import { describe, expect, it } from 'vitest';
import { findingText, linesText, readReport } from './import-report';

const REPORT = [
  'line,severity,code,column',
  '3,ERROR,required,member_number',
  '7,ERROR,required,member_number',
  '4,ERROR,member_number_taken,member_number',
  '0,ERROR,file_has_no_members,',
  '2,WARNING,phone_missing,',
  '',
].join('\r\n');

describe('the report of a trial run', () => {
  it('is one row for each kind of finding, with its lines', () => {
    expect(readReport(REPORT)).toEqual({
      errors: [
        { code: 'required', column: 'member_number', lines: [3, 7] },
        { code: 'member_number_taken', column: 'member_number', lines: [4] },
        { code: 'file_has_no_members', column: null, lines: [0] },
      ],
      warnings: [{ code: 'phone_missing', column: null, lines: [2] }],
    });
  });

  it('is empty where nothing was found', () => {
    expect(readReport('line,severity,code,column\r\n')).toEqual({ errors: [], warnings: [] });
  });

  it('names the lines, the first ones where there are many', () => {
    expect(linesText([0])).toBe('The whole file');
    expect(linesText([4])).toBe('4');
    expect(linesText([3, 7])).toBe('3, 7');
    expect(linesText(Array.from({ length: 12 }, (_, index) => index + 1))).toBe(
      '1, 2, 3, 4, 5, 6, 7, 8 and 4 more',
    );
  });

  it('says every finding of the platform in words, and one it doesn’t know as it is', () => {
    expect(findingText('member_number_taken')).toBe('A member already has this number.');
    expect(findingText('exit_reason_not_allowed')).toBe(
      'Only a member who left has a reason they left.',
    );
    expect(findingText('something_new')).toBe('Something new');
  });
});
