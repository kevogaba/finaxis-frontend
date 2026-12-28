import { humanizeEnum } from '@/components/data-display/status-chip';

/** One kind of finding of a trial run, on every line that has it. */
export interface ImportFinding {
  code: string;
  /** The column's name in the file, or `null` for the line or the file as a whole. */
  column: string | null;
  /** 0 is the file itself. */
  lines: number[];
}

/** The most findings the platform keeps, the errors first. */
export const MAX_FINDINGS = 5000;

/**
 * The platform's report (`line,severity,code,column`), one row for each kind of finding. Every cell
 * is a number or a name from a closed set, so none is quoted.
 */
export function readReport(csv: string): { errors: ImportFinding[]; warnings: ImportFinding[] } {
  const found = {
    ERROR: new Map<string, ImportFinding>(),
    WARNING: new Map<string, ImportFinding>(),
  };
  for (const row of csv.split(/\r?\n/).slice(1)) {
    const [line, severity, code, column] = row.split(',');
    if (!code || (severity !== 'ERROR' && severity !== 'WARNING')) continue;
    const key = `${code},${column ?? ''}`;
    const finding = found[severity].get(key) ?? {
      code,
      column: column === '' || column === undefined ? null : column,
      lines: [],
    };
    finding.lines.push(Number(line));
    found[severity].set(key, finding);
  }
  return { errors: [...found.ERROR.values()], warnings: [...found.WARNING.values()] };
}

const LINES_SHOWN = 8;

export function linesText(lines: readonly number[]): string {
  if (lines.includes(0)) return 'The whole file';
  const shown = lines.slice(0, LINES_SHOWN).join(', ');
  const more = lines.length - LINES_SHOWN;
  return more > 0 ? `${shown} and ${String(more)} more` : shown;
}

/** `ImportCode`, in words. */
const FINDINGS: Readonly<Record<string, string>> = {
  file_not_utf8: 'The file isn’t UTF-8 text. Save it as “CSV UTF-8”.',
  file_not_csv: 'This line isn’t valid CSV. A quote is probably not closed.',
  file_has_no_members: 'The file names no member.',
  too_many_members: 'The file has more than 2,000 members. Split it.',
  too_many_lines: 'The file has more than 20,000 lines. Split it.',
  unknown_record_type: 'The first cell isn’t one of the kinds of line in the layout.',
  too_many_columns: 'The line has more cells than its kind of line takes.',
  required: 'This has to be filled in.',
  invalid_value: 'This isn’t a value the column takes.',
  text_too_long: 'This is too long.',
  member_number_repeated: 'The file has this member number twice.',
  member_number_taken: 'A member already has this number.',
  member_number_exhausts_counter: 'This number is so high that no new number could follow it.',
  member_not_in_file: 'No MEMBER line has this member number.',
  branch_unknown: 'No branch has this code.',
  branch_not_active: 'This branch isn’t active.',
  language_not_supported: 'The institution doesn’t use this language.',
  date_in_future: 'This date hasn’t come yet.',
  exit_date_required: 'A member who left needs the date they left on.',
  exit_date_not_allowed: 'Only a member who left has a date they left on.',
  exit_before_joining: 'They left before they joined.',
  exit_reason_not_allowed: 'Only a member who left has a reason they left.',
  under_age: 'The member is under age.',
  not_for_member_type: 'This isn’t for this type of member.',
  repeated_for_member: 'The member has this already in the file.',
  too_many_for_member: 'The member has too many of these.',
  identifier_duplicate_in_file: 'Two members in the file have this number or contact.',
  identifier_already_held: 'A member already has this number or contact.',
  allocation_not_allowed: 'Only a nominee has a share.',
  allocation_invalid: 'This share isn’t a percentage.',
  allocation_exceeded: 'The nominees’ shares come to more than 100%.',
  incomplete_pair: 'This needs the column that goes with it, or neither.',
  employer_unknown: 'No employer has this code.',
  employer_not_active: 'This employer isn’t active.',
  periods_overlap: 'Two periods of employment overlap.',
  payroll_number_taken: 'Somebody else has this payroll number.',
  signatory_not_eligible: 'This member can’t sign for another.',
  member_number_far_ahead: 'This number is far above the next one the institution gives.',
  date_of_birth_missing: 'No date of birth.',
  gender_missing: 'No gender.',
  marital_status_missing: 'No marital status.',
  occupation_missing: 'No occupation.',
  address_missing: 'No address.',
  identity_number_missing: 'No identity number.',
  registration_number_missing: 'No registration number.',
  tax_number_missing: 'No tax number.',
  phone_missing: 'No phone number.',
  identifier_expired: 'The document has expired.',
  next_of_kin_missing: 'No next of kin.',
  allocation_incomplete: 'The nominees’ shares come to less than 100%.',
  nominee_incomplete: 'A nominee’s details are incomplete.',
  guardian_missing: 'A nominee under age has no guardian.',
  mandate_rule_missing: 'It isn’t said who signs.',
  signatories_insufficient: 'There are too few signatories.',
  signatory_not_active: 'A signatory isn’t an active member.',
  consent_missing: 'No consent to keep their details.',
};

export const findingText = (code: string): string => FINDINGS[code] ?? humanizeEnum(code);
