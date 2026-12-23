export type PlacedLine = {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

const MIN_COLUMN_LINES = 3;
/** Headers may run across both columns, but regular text may not. */
const MAX_CROSSING_SHARE = 0.15;
/** How far a line must reach into both columns, as a share of the page, to count as a header. */
const HEADER_REACH = 0.1;
/** Question numbers sit this close to the text they belong to, as a share of the page. */
const NUMBER_GAP = 0.06;

/**
 * Puts recognized lines in the order a person reads them: one column at a time, top to bottom.
 * Text recognition returns them in groups, which can place the choices before their question.
 */
export function joinLinesInReadingOrder(lines: PlacedLine[]) {
  const sorted = [...lines].sort((a, b) => middle(a) - middle(b));
  const pageWidth = Math.max(...lines.map(rightEdge)) - Math.min(...lines.map((line) => line.left));
  const gutter = findGutter(sorted);

  if (gutter === null) {
    return joinRows(sorted);
  }

  const parts: string[] = [];
  let left: PlacedLine[] = [];
  let right: PlacedLine[] = [];
  const finishColumns = () => {
    parts.push(joinRows(left), joinRows(right));
    left = [];
    right = [];
  };

  for (const line of sorted) {
    const reach = Math.min(gutter - line.left, rightEdge(line) - gutter);
    const isNumberOfRightColumn =
      /^\W*\d{1,3}\W*$/.test(line.text) && gutter - rightEdge(line) < pageWidth * NUMBER_GAP;

    if (reach > pageWidth * HEADER_REACH) {
      finishColumns();
      parts.push(line.text);
    } else if (line.left + line.width / 2 < gutter && !isNumberOfRightColumn) {
      left.push(line);
    } else {
      right.push(line);
    }
  }

  finishColumns();
  return parts.filter(Boolean).join('\n');
}

/** Finds the empty strip between two columns, or null when the page has only one. */
function findGutter(lines: PlacedLine[]) {
  const start = Math.min(...lines.map((line) => line.left));
  const end = Math.max(...lines.map(rightEdge));
  let best: { x: number; crossing: number } | null = null;

  // Checked from the center outwards, so the most central strip wins a tie.
  for (let step = 0; step <= 30; step += 1) {
    const offset = Math.ceil(step / 2) * (step % 2 ? 0.01 : -0.01);
    const x = start + (end - start) * (0.5 + offset);
    const crossing = lines.filter((line) => crosses(line, x)).length;
    const leftCount = lines.filter((line) => rightEdge(line) <= x).length;
    const rightCount = lines.length - crossing - leftCount;

    if (
      crossing <= lines.length * MAX_CROSSING_SHARE &&
      Math.min(leftCount, rightCount) >= MIN_COLUMN_LINES &&
      (!best || crossing < best.crossing)
    ) {
      best = { x, crossing };
    }
  }

  return best?.x ?? null;
}

/** Joins pieces that sit side by side, such as a question number and its question. */
function joinRows(lines: PlacedLine[]) {
  const rows: PlacedLine[][] = [];

  for (const line of lines) {
    const row = rows[rows.length - 1];
    const previous = row?.[row.length - 1];

    if (
      previous &&
      Math.abs(middle(line) - middle(previous)) < Math.min(line.height, previous.height) / 2
    ) {
      row.push(line);
    } else {
      rows.push([line]);
    }
  }

  return rows
    .map((row) =>
      row
        .sort((a, b) => a.left - b.left)
        .map((line) => line.text)
        .join(' ')
    )
    .join('\n');
}

function crosses(line: PlacedLine, x: number) {
  return line.left < x && rightEdge(line) > x;
}

function rightEdge(line: PlacedLine) {
  return line.left + line.width;
}

function middle(line: PlacedLine) {
  return line.top + line.height / 2;
}
