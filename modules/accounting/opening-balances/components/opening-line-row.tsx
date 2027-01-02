'use client';

import { memo } from 'react';
import Autocomplete, { createFilterOptions } from '@mui/material/Autocomplete';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import { formatAmount } from '@/lib/accounting/money';
import {
  isForeignLine,
  lineFunctionalAmount,
  type EditorLine,
  type LineProblems,
} from '../opening-lines';
import type { OpeningAccountOption, OpeningBranchOption } from '../opening-options';

/** The menu shows the first matches only; typing narrows a long chart. */
const filterAccounts = createFilterOptions<OpeningAccountOption>({
  limit: 50,
  stringify: (option) => `${option.code} ${option.name}`,
});

const CONTROL_WARNING =
  'Nothing gives the detail of this control account yet, so this line will be refused when you submit.';
/** The control accounts whose detail is stated elsewhere, and where. */
const DETAIL_NOTES: Readonly<Record<string, string>> = {
  SHARE_CAPITAL:
    "Must equal the branch's members' shares. Add those on the Members' shares tab before you submit.",
  MEMBER_DEPOSITS:
    "Must equal the branch's member deposits. Add those on the Member deposits tab before you submit.",
  SAVINGS_DEPOSITS:
    "Must equal the branch's savings. Add those on the Savings tab before you submit.",
  ACCRUED_INTEREST_PAYABLE:
    "Must equal the interest owed on the branch's savings. Add it on the Savings tab before you submit.",
  LOAN_PRINCIPAL:
    "Must equal what is still owed of the branch's loans. Add those on the Loans tab before you submit.",
  ACCRUED_INTEREST_RECEIVABLE:
    "Must equal the interest owed on the branch's loans. Add it on the Loans tab before you submit.",
  TELLER_CASH: "Must equal the first count of the branch's tills.",
};

const HEAD_OFFICE = 'head-office';

/** A field's label for assistive technology; the column header is what a sighted reader has. */
const hidden = (label: string) => <span className="sr-only">{label}</span>;

/** The ids the editor focuses: a field to correct, or the control beside a removed line. */
export const lineFieldId = (key: string, field: 'account' | 'amount' | 'rate' | 'remove') =>
  `opening-${field}-${key}`;

interface OpeningLineRowProps {
  line: EditorLine;
  /** 1-based, as the platform numbers it. */
  number: number;
  functionalCurrency: string;
  accounts: readonly OpeningAccountOption[];
  branches: readonly OpeningBranchOption[];
  problems: LineProblems | undefined;
  /** What the platform said about this line at the last save. */
  refusal: string | undefined;
  /** The draft's only line can't be removed, nor any while a save runs. */
  atMinimum: boolean;
  pending: boolean;
  onChange: (key: string, change: Partial<EditorLine>) => void;
  onRemove: (key: string) => void;
}

/** One editable line. Memoised: typing in one line re-renders that line and the totals only. */
export const OpeningLineRow = memo(function OpeningLineRow({
  line,
  number,
  functionalCurrency,
  accounts,
  branches,
  problems,
  refusal,
  atMinimum,
  pending,
  onChange,
  onRemove,
}: OpeningLineRowProps) {
  const account = accounts.find((option) => option.id === line.accountId) ?? null;
  const foreign = isForeignLine(line, functionalCurrency);
  const functional = lineFunctionalAmount(line, functionalCurrency);
  const position = `line ${String(number)}`;
  const accountError = problems?.account ?? refusal;
  const accountNote =
    accountError ??
    (account?.available === false
      ? "This account can't be used on a new line. Check it, or choose another."
      : account !== null && account.controlKind !== null
        ? (DETAIL_NOTES[account.controlKind] ?? CONTROL_WARNING)
        : line.accountId !== '' && account === null
          ? "This line's account couldn't be read. It's kept as it is unless you choose another."
          : undefined);
  return (
    <TableRow sx={{ '& > td': { verticalAlign: 'top' } }}>
      <TableCell sx={{ pt: 3.25 }}>{number}</TableCell>
      <TableCell>
        <Autocomplete
          size="small"
          options={accounts}
          value={account}
          filterOptions={filterAccounts}
          getOptionLabel={(option) => `${option.code} · ${option.name}`}
          getOptionDisabled={(option) => !option.available}
          isOptionEqualToValue={(option, selected) => option.id === selected.id}
          onChange={(_event, option) => {
            onChange(line.key, {
              accountId: option?.id ?? '',
              currency: option?.currencyCode ?? '',
              // Both belong to the account that was there before.
              rate: '',
              subledgerItemCount: null,
            });
          }}
          id={lineFieldId(line.key, 'account')}
          renderInput={(params) => (
            <TextField
              {...params}
              label={hidden(`Account, ${position}`)}
              error={accountError !== undefined}
              // The column is too narrow for a full name, which would otherwise be cut off.
              helperText={
                account === null ? (
                  accountNote
                ) : (
                  <>
                    <span className="block">{account.name}</span>
                    {accountNote}
                  </>
                )
              }
            />
          )}
        />
      </TableCell>
      <TableCell>
        <TextField
          select
          fullWidth
          size="small"
          label={hidden(`Branch, ${position}`)}
          value={line.branchId ?? HEAD_OFFICE}
          onChange={(event) => {
            const value = event.target.value;
            onChange(line.key, { branchId: value === HEAD_OFFICE ? null : value });
          }}
        >
          <MenuItem value={HEAD_OFFICE}>Head office</MenuItem>
          {branches.map((branch) => (
            <MenuItem key={branch.id} value={branch.id} disabled={!branch.available}>
              {branch.available ? branch.name : `${branch.name} (not active)`}
            </MenuItem>
          ))}
        </TextField>
      </TableCell>
      <TableCell>
        <TextField
          select
          fullWidth
          size="small"
          label={hidden(`Side, ${position}`)}
          value={line.side}
          onChange={(event) => {
            onChange(line.key, { side: event.target.value === 'CREDIT' ? 'CREDIT' : 'DEBIT' });
          }}
        >
          <MenuItem value="DEBIT">Debit</MenuItem>
          <MenuItem value="CREDIT">Credit</MenuItem>
        </TextField>
      </TableCell>
      <TableCell>
        <TextField
          fullWidth
          size="small"
          id={lineFieldId(line.key, 'amount')}
          label={hidden(`Amount${line.currency === '' ? '' : ` in ${line.currency}`}, ${position}`)}
          value={line.amount}
          onChange={(event) => {
            onChange(line.key, { amount: event.target.value });
          }}
          error={problems?.amount !== undefined}
          helperText={problems?.amount}
          slotProps={{
            htmlInput: { inputMode: 'decimal', maxLength: 24 },
            input: {
              startAdornment:
                line.currency === '' ? undefined : (
                  <InputAdornment position="start">{line.currency}</InputAdornment>
                ),
            },
          }}
        />
      </TableCell>
      <TableCell>
        {foreign ? (
          <TextField
            fullWidth
            size="small"
            id={lineFieldId(line.key, 'rate')}
            label={hidden(`Rate, ${position}`)}
            value={line.rate}
            onChange={(event) => {
              onChange(line.key, { rate: event.target.value });
            }}
            error={problems?.rate !== undefined}
            helperText={problems?.rate ?? `${functionalCurrency} for 1 ${line.currency}`}
            slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 21 } }}
          />
        ) : (
          <Typography variant="body2" sx={{ pt: 2.5, color: 'text.secondary' }}>
            —
          </Typography>
        )}
      </TableCell>
      <TableCell sx={{ pt: 4, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
        {functional === null ? '—' : formatAmount(functional, functionalCurrency)}
      </TableCell>
      <TableCell>
        <IconButton
          id={lineFieldId(line.key, 'remove')}
          aria-label={`Remove ${position}`}
          disabled={atMinimum || pending}
          onClick={() => {
            onRemove(line.key);
          }}
        >
          <DeleteOutlined />
        </IconButton>
      </TableCell>
    </TableRow>
  );
});
