/**
 * The screen-reader-only style of a report table's caption. It has MUI `visuallyHidden`'s shape
 * (`@mui/utils` is not a direct dependency, so the shape is written here once). It stays a 1 px box,
 * never a 0-size one: axe reads the caption from a box it can lay out. The page heading names the
 * report on screen.
 */
export const CAPTION_SR_ONLY = {
  border: 0,
  clip: 'rect(0 0 0 0)',
  height: '1px',
  margin: '-1px',
  overflow: 'hidden',
  padding: 0,
  position: 'absolute',
  whiteSpace: 'nowrap',
  width: '1px',
} as const;
