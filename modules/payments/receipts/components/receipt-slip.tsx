import Box from '@mui/material/Box';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import { formatCash } from '../../tills/till-rules';
import type { Slip } from '../receipt-contract';
import { CHANNEL_LABELS, typedReference } from '../receipt-rules';

export type Paper = 'SLIP' | 'A4';

/** The slip as the page passes it: every part by its name. */
export type NamedSlip = Omit<Slip, 'parts'> & {
  parts: readonly { name: string; amount: string }[];
};

/** What a member takes home. It names their number and never their name, in case it is left behind. */
export function ReceiptSlip({
  slip,
  paper,
  timeZone,
}: {
  slip: NamedSlip;
  paper: Paper;
  timeZone: string;
}) {
  const cash = (amount: string) => formatCash(amount, slip.currencyCode);
  const reference = typedReference(slip.reference);
  const lines: (readonly [string, string])[] = [
    ['Receipt', slip.number],
    [
      'Date',
      `${formatBusinessDate(slip.businessDate, 'long')}, ${formatInstant(slip.recordedAt, timeZone).time}`,
    ],
    ...(slip.memberNumber !== null ? [['Member number', slip.memberNumber] as const] : []),
    ['Paid by', CHANNEL_LABELS[slip.channel]],
    ...(reference !== null ? [['Reference', reference] as const] : []),
    ...(slip.tillCode !== null ? [['Till', slip.tillCode] as const] : []),
  ];
  return (
    <Box
      sx={{
        width: paper === 'SLIP' ? '72mm' : '120mm',
        fontSize: paper === 'SLIP' ? '10pt' : '12pt',
        lineHeight: 1.45,
        color: 'common.black',
        bgcolor: 'common.white',
        '& dl': { m: 0, py: '2mm', borderTop: '1px dashed', borderColor: 'common.black' },
        '& dl > div': { display: 'flex', justifyContent: 'space-between', gap: '4mm' },
        '& dd': { m: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
      }}
    >
      <Box sx={{ pb: '2mm', textAlign: 'center' }}>
        <Box sx={{ fontWeight: 700, fontSize: '1.2em' }}>{slip.organisationName}</Box>
        <Box>{slip.branchName}</Box>
        {slip.undone && <Box sx={{ fontWeight: 700 }}>UNDONE: this receipt no longer counts</Box>}
        {slip.uncleared && <Box sx={{ fontWeight: 700 }}>Paid once the cheque clears</Box>}
      </Box>
      <dl>
        {lines.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <dl>
        {slip.parts.map(({ name, amount }, index) => (
          // Two parts may share a name, never a place.
          <div key={index}>
            <dt>{name}</dt>
            <dd>{cash(amount)}</dd>
          </div>
        ))}
        <Box sx={{ fontWeight: 700, fontSize: '1.2em' }}>
          <dt>Total</dt>
          <dd>{cash(slip.amount)}</dd>
        </Box>
      </dl>
    </Box>
  );
}
