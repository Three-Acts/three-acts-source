/** A row's place in its list, measured when the drag starts. */
export type RowBox = { top: number; height: number };

/** Where the lifted row lands: it takes a neighbour's place once its leading edge passes that neighbour's middle. */
export function landingIndex(rows: readonly RowBox[], from: number, dy: number): number {
  const { top, height } = rows[from];
  const middle = (row: RowBox) => row.top + row.height / 2;
  if (dy < 0) {
    const above = rows.findIndex((row, index) => index < from && top + dy < middle(row));
    return above < 0 ? from : above;
  }
  // Rows below are in order, so the ones it has passed come first.
  return from + rows.slice(from + 1).filter((row) => top + height + dy > middle(row)).length;
}

/** How far each other row moves to leave the lifted row's gap at `to`. */
export function rowShift(rows: readonly RowBox[], from: number, to: number, index: number): number {
  const { height } = rows[from];
  if (index > from && index <= to) return -height;
  return index < from && index >= to ? height : 0;
}

/** The top of the gap the lifted row leaves at `to`. */
export function gapTop(rows: readonly RowBox[], from: number, to: number): number {
  return to > from ? rows[to].top + rows[to].height - rows[from].height : rows[to].top;
}
