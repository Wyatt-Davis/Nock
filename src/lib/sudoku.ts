export type Digit = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type Grid = (Digit | null)[][];
export type UnitKind = "cell" | "row" | "col" | "box";
export type VerdictKind = "correct" | "incorrect" | "ambiguous" | "contradiction";

export type Verdict = {
  kind: VerdictKind;
  /** Why an incorrect verdict happened. Unused for other kinds. */
  reason: "incomplete" | "mismatch" | "duplicate" | "nosolution" | null;
  /** Short specific line, such as "Duplicate 5 in Row 1". */
  note?: string | null;
  wrong: boolean[][];
  /** Cells the clues do not determine. Only meaningful for an ambiguous unit. */
  open: boolean[][];
};

const ALL = 0x1ff;

export const EXAMPLE_CLUES =
  "530070000600195000098000060800060003400803001700020006060000280000419005000080079";

export function emptyGrid(): Grid {
  return Array.from({ length: 9 }, () => Array<Digit | null>(9).fill(null));
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.slice());
}

export function blankMask(): boolean[][] {
  return Array.from({ length: 9 }, () => Array<boolean>(9).fill(false));
}

export function isDigit(value: number): value is Digit {
  return Number.isInteger(value) && value >= 1 && value <= 9;
}

/** Digit from a physical key. Shift turns event.key into a symbol, so answer-phase clue entry uses code. */
export function digitFromCode(code: string): Digit | null {
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return match ? (Number(match[1]) as Digit) : null;
}

/** Put `digit` in as a clue and drop any answer in that cell. No-op when it is already that clue. */
export function applyAnswerClue(
  givens: Grid,
  entries: Grid,
  r: number,
  c: number,
  digit: Digit,
): { givens: Grid; entries: Grid; changed: boolean } {
  if (givens[r][c] === digit && entries[r][c] == null) return { givens, entries, changed: false };
  const nextGivens = cloneGrid(givens);
  const nextEntries = cloneGrid(entries);
  nextGivens[r][c] = digit;
  nextEntries[r][c] = null;
  return { givens: nextGivens, entries: nextEntries, changed: true };
}

/** Turn a clue back into an answer of the same digit. No-op when the cell is not a clue. */
export function releaseAnswerClue(
  givens: Grid,
  entries: Grid,
  r: number,
  c: number,
): { givens: Grid; entries: Grid; changed: boolean } {
  const digit = givens[r][c];
  if (digit == null) return { givens, entries, changed: false };
  const nextGivens = cloneGrid(givens);
  const nextEntries = cloneGrid(entries);
  nextGivens[r][c] = null;
  nextEntries[r][c] = digit;
  return { givens: nextGivens, entries: nextEntries, changed: true };
}

/** Remove a clue. No-op when the cell is not a clue. */
export function clearAnswerClue(givens: Grid, r: number, c: number): { givens: Grid; changed: boolean } {
  if (givens[r][c] == null) return { givens, changed: false };
  const nextGivens = cloneGrid(givens);
  nextGivens[r][c] = null;
  return { givens: nextGivens, changed: true };
}

export function isGrid(value: unknown): value is Grid {
  if (!Array.isArray(value) || value.length !== 9) return false;
  return value.every(
    (row) =>
      Array.isArray(row) &&
      row.length === 9 &&
      row.every((cell) => cell === null || (typeof cell === "number" && isDigit(cell))),
  );
}

export function parseDigits(text: string): (Digit | null)[] {
  const out: (Digit | null)[] = [];
  for (const ch of text) {
    if (ch >= "1" && ch <= "9") out.push(Number(ch) as Digit);
    else if (ch === "0" || ch === "." || ch === "·" || ch === "-") out.push(null);
  }
  return out;
}

export type PuzzleParse = { ok: true; digits: (Digit | null)[] } | { ok: false; error: string };

/** Strict 81-cell puzzle. Whitespace and line breaks are ignored. */
export function parsePuzzle(text: string): PuzzleParse {
  const compact = text.replace(/[\s\u00a0]+/g, "");
  if (compact.length === 0) return { ok: false, error: "Paste a puzzle first." };
  if (compact.length !== 81) {
    return { ok: false, error: `Need 81 cells, found ${compact.length}. Use 1–9, and 0 or . for empty.` };
  }
  if (!/^[0-9.]+$/.test(compact)) {
    return { ok: false, error: "Only digits, 0, and . are allowed." };
  }
  const digits = compact.split("").map((ch) => (ch === "0" || ch === "." ? null : (Number(ch) as Digit)));
  const clash = clueConflictMessage(gridFromDigits(digits));
  if (clash) return { ok: false, error: clash };
  return { ok: true, digits };
}

/** First two cells of the first repeated clue, such as "Clues in R1C1 and R1C2 conflict". */
export function clueConflictMessage(grid: Grid): string | null {
  for (const kind of ["row", "col", "box"] as const) {
    for (let index = 0; index < 9; index++) {
      const seen = new Map<Digit, Array<[number, number]>>();
      for (const [r, c] of unitCells(kind, index)) {
        const value = grid[r][c];
        if (value == null) continue;
        const list = seen.get(value);
        if (list) list.push([r, c]);
        else seen.set(value, [[r, c]]);
      }
      for (const cells of seen.values()) {
        if (cells.length < 2) continue;
        const [a, b] = cells;
        return `Clues in R${a[0] + 1}C${a[1] + 1} and R${b[0] + 1}C${b[1] + 1} conflict`;
      }
    }
  }
  return null;
}

export function formatPuzzle(grid: Grid): string {
  let out = "";
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) out += grid[r][c] == null ? "." : String(grid[r][c]);
  return out;
}

export function gridFromDigits(digits: readonly (Digit | null)[]): Grid {
  const grid = emptyGrid();
  const n = Math.min(81, digits.length);
  for (let i = 0; i < n; i++) grid[Math.floor(i / 9)][i % 9] = digits[i] ?? null;
  return grid;
}

/** Next non-clue in reading order, wrapping rows and then the board. Stays put if every cell is a clue. */
export function advancePastClues(givens: Grid, r: number, c: number, dir: 1 | -1): [number, number] {
  for (let step = 1; step <= 81; step++) {
    const i = (r * 9 + c + dir * step + 162) % 81;
    const nr = Math.floor(i / 9);
    const nc = i % 9;
    if (givens[nr][nc] == null) return [nr, nc];
  }
  return [r, c];
}

/**
 * Arrow target. Every arrow moves one cell and lands on clues.
 * Left and right walk in reading order: the end of a row continues at the
 * start of the next, and the board wraps. Up and down do not wrap while answering.
 */
export function arrowStep(
  r: number,
  c: number,
  key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown",
  placing: "clues" | "answers",
): [number, number] {
  if (key === "ArrowLeft" || key === "ArrowRight") {
    const dir = key === "ArrowRight" ? 1 : -1;
    const i = (r * 9 + c + dir + 81) % 81;
    return [Math.floor(i / 9), i % 9];
  }
  const dr = key === "ArrowUp" ? -1 : 1;
  if (placing === "clues") return [(r + dr + 9) % 9, c];
  const nr = r + dr;
  if (nr < 0 || nr > 8) return [r, c];
  return [nr, c];
}

/** Next non-clue in one cardinal direction. Does not wrap; stays put when none remains. */
export function stepPastClues(givens: Grid, r: number, c: number, dr: -1 | 0 | 1, dc: -1 | 0 | 1): [number, number] {
  if (dr === 0 && dc === 0) return [r, c];
  let nr = r + dr;
  let nc = c + dc;
  while (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) {
    if (givens[nr][nc] == null) return [nr, nc];
    nr += dr;
    nc += dc;
  }
  return [r, c];
}

/** Next non-clue inside an ordered unit, wrapping within that list. Stays put if each cell is a clue. */
export function advanceInCells(
  givens: Grid,
  cells: Array<[number, number]>,
  r: number,
  c: number,
  dir: 1 | -1,
): [number, number] {
  if (cells.length === 0) return [r, c];
  const idx = cells.findIndex(([rr, cc]) => rr === r && cc === c);
  if (idx < 0) {
    for (let i = 0; i < cells.length; i++) {
      const at = dir === 1 ? i : cells.length - 1 - i;
      const [rr, cc] = cells[at];
      if (givens[rr][cc] == null) return [rr, cc];
    }
    return [r, c];
  }
  for (let step = 1; step <= cells.length; step++) {
    const next = (((idx + dir * step) % cells.length) + cells.length) % cells.length;
    const [rr, cc] = cells[next];
    if (givens[rr][cc] == null) return [rr, cc];
  }
  return [r, c];
}

export function unitCells(kind: UnitKind, index: number): Array<[number, number]> {
  if (kind === "cell") {
    return [[Math.floor(index / 9), index % 9]];
  }
  const cells: Array<[number, number]> = [];
  if (kind === "row") {
    for (let c = 0; c < 9; c++) cells.push([index, c]);
  } else if (kind === "col") {
    for (let r = 0; r < 9; r++) cells.push([r, index]);
  } else {
    const br = Math.floor(index / 3) * 3;
    const bc = (index % 3) * 3;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) cells.push([br + r, bc + c]);
    }
  }
  return cells;
}

function boxOf(r: number, c: number): number {
  return Math.floor(r / 3) * 3 + Math.floor(c / 3);
}

function bitToDigit(bit: number): Digit {
  return (32 - Math.clz32(bit)) as Digit;
}

type Masks = {
  rows: number[];
  cols: number[];
  boxes: number[];
  bans: number[][];
};

function emptyBans(): number[][] {
  return Array.from({ length: 9 }, () => Array<number>(9).fill(0));
}

/** Returns null when the filled cells already contradict each other or a ban. */
function initMasks(grid: Grid, bans: number[][]): Masks | null {
  const rows = Array<number>(9).fill(ALL);
  const cols = Array<number>(9).fill(ALL);
  const boxes = Array<number>(9).fill(ALL);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const value = grid[r][c];
      if (value == null) continue;
      const bit = 1 << (value - 1);
      if ((bans[r][c] & bit) !== 0) return null;
      const b = boxOf(r, c);
      if ((rows[r] & bit) === 0 || (cols[c] & bit) === 0 || (boxes[b] & bit) === 0) return null;
      rows[r] ^= bit;
      cols[c] ^= bit;
      boxes[b] ^= bit;
    }
  }
  return { rows, cols, boxes, bans };
}

/** Up to `limit` completions. Bitmask exact-cover search with minimum-remaining-values. */
export function solutions(grid: Grid, limit = 2, bans?: number[][]): Digit[][][] {
  const mask = initMasks(grid, bans ?? emptyBans());
  if (!mask) return [];

  const board = cloneGrid(grid);
  const out: Digit[][][] = [];

  const dfs = (): void => {
    if (out.length >= limit) return;

    let bestR = -1;
    let bestC = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (board[r][c] != null) continue;
        const available =
          mask.rows[r] & mask.cols[c] & mask.boxes[boxOf(r, c)] & (ALL ^ mask.bans[r][c]);
        let count = 0;
        let bits = available;
        while (bits) {
          bits &= bits - 1;
          count++;
        }
        if (count === 0) return;
        if (count < bestCount) {
          bestCount = count;
          bestMask = available;
          bestR = r;
          bestC = c;
          if (count === 1) break;
        }
      }
      if (bestCount === 1) break;
    }

    if (bestR === -1) {
      out.push(board.map((row) => row.slice() as Digit[]));
      return;
    }

    const b = boxOf(bestR, bestC);
    let bits = bestMask;
    while (bits) {
      const bit = bits & -bits;
      bits ^= bit;
      board[bestR][bestC] = bitToDigit(bit);
      mask.rows[bestR] ^= bit;
      mask.cols[bestC] ^= bit;
      mask.boxes[b] ^= bit;
      dfs();
      mask.rows[bestR] ^= bit;
      mask.cols[bestC] ^= bit;
      mask.boxes[b] ^= bit;
      board[bestR][bestC] = null;
      if (out.length >= limit) return;
    }
  };

  dfs();
  return out;
}

export function conflictCells(grid: Grid): boolean[][] {
  const bad = blankMask();
  const mark = (cells: Array<[number, number]>) => {
    const seen = new Map<number, Array<[number, number]>>();
    for (const [r, c] of cells) {
      const value = grid[r][c];
      if (value == null) continue;
      const list = seen.get(value);
      if (list) list.push([r, c]);
      else seen.set(value, [[r, c]]);
    }
    for (const list of seen.values()) {
      if (list.length < 2) continue;
      for (const [r, c] of list) bad[r][c] = true;
    }
  };
  for (let i = 0; i < 9; i++) {
    mark(unitCells("row", i));
    mark(unitCells("col", i));
    mark(unitCells("box", i));
  }
  return bad;
}

/**
 * Clues are never marked for a duplicate unless they repeat another clue.
 * When an entry repeats a clue, only the entry is marked.
 */
export function spareClues(givens: Grid, wrong: boolean[][]): boolean[][] {
  const clueClash = conflictCells(givens);
  return wrong.map((row, r) => row.map((bad, c) => bad && (givens[r][c] == null || clueClash[r][c])));
}

function anyMarked(mask: boolean[][], cells?: Array<[number, number]>): boolean {
  if (!cells) return mask.some((row) => row.some(Boolean));
  return cells.some(([r, c]) => mask[r][c]);
}

function markDeepContradiction(grid: Grid, wrong: boolean[][]) {
  const local = conflictCells(grid);
  if (anyMarked(local)) {
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) wrong[r][c] = local[r][c];
    return;
  }

  const filled: Array<[number, number]> = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) if (grid[r][c] != null) filled.push([r, c]);
  }

  let found = false;
  for (const [r, c] of filled) {
    const trial = cloneGrid(grid);
    trial[r][c] = null;
    if (solutions(trial, 1).length > 0) {
      wrong[r][c] = true;
      found = true;
    }
  }
  if (!found) for (const [r, c] of filled) wrong[r][c] = true;
}

export function duplicateReport(grid: Grid): { note: string; wrong: boolean[][] } | null {
  const wrong = blankMask();
  let note: string | null = null;
  for (let i = 0; i < 9; i++) {
    for (const kind of ["row", "col", "box"] as const) {
      const found = houseDuplicate(grid, kind, i);
      if (!found) continue;
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) if (found.wrong[r][c]) wrong[r][c] = true;
      }
      if (!note) note = found.note;
    }
  }
  return note ? { note, wrong } : null;
}

/** A repeated digit inside one row, column, or box, named for that house. */
function houseDuplicate(
  grid: Grid,
  kind: "row" | "col" | "box",
  index: number,
): { note: string; wrong: boolean[][] } | null {
  const wrong = blankMask();
  const seen = new Map<number, Array<[number, number]>>();
  for (const [r, c] of unitCells(kind, index)) {
    const value = grid[r][c];
    if (value == null) continue;
    const list = seen.get(value);
    if (list) list.push([r, c]);
    else seen.set(value, [[r, c]]);
  }
  const label = kind === "row" ? "Row" : kind === "col" ? "Column" : "Box";
  let note: string | null = null;
  for (const [value, list] of seen) {
    if (list.length < 2) continue;
    for (const [r, c] of list) wrong[r][c] = true;
    if (!note) note = `Duplicate ${value} in ${label} ${index + 1}`;
  }
  return note ? { note, wrong } : null;
}

/** One repeated digit, even when the same cells also clash in another house. */
export function listDuplicateGroups(grid: Grid): Array<{ digit: Digit; cells: Array<[number, number]> }> {
  const parent = new Map<string, string>();
  const digitOf = new Map<string, Digit>();
  const key = (r: number, c: number) => `${r}-${c}`;
  const find = (id: string): string => {
    const next = parent.get(id) ?? id;
    if (next === id) return id;
    const root = find(next);
    parent.set(id, root);
    return root;
  };
  const unite = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (let index = 0; index < 9; index++) {
    for (const kind of ["row", "col", "box"] as const) {
      const buckets = new Map<Digit, string[]>();
      for (const [r, c] of unitCells(kind, index)) {
        const value = grid[r][c];
        if (value == null) continue;
        const id = key(r, c);
        const list = buckets.get(value);
        if (list) list.push(id);
        else buckets.set(value, [id]);
      }
      for (const [digit, ids] of buckets) {
        if (ids.length < 2) continue;
        for (const id of ids) {
          if (!parent.has(id)) parent.set(id, id);
          digitOf.set(id, digit);
        }
        for (let i = 1; i < ids.length; i++) unite(ids[0], ids[i]);
      }
    }
  }
  const grouped = new Map<string, Array<[number, number]>>();
  for (const id of digitOf.keys()) {
    const root = find(id);
    const [r, c] = id.split("-").map(Number);
    const list = grouped.get(root);
    if (list) list.push([r, c]);
    else grouped.set(root, [[r, c]]);
  }
  return [...grouped.values()].map((cells) => ({
    digit: digitOf.get(key(cells[0][0], cells[0][1]))!,
    cells,
  }));
}

/** User-facing empty-cell line. One empty cell is singular; a lone cell unit keeps its own sentence. */
export function emptyResult(count: number, unit?: { kind: UnitKind; index: number }): string {
  if (unit?.kind === "cell") return `Cell ${unit.index + 1} is empty.`;
  const phrase = count === 1 ? "1 empty cell" : "Empty cells";
  if (!unit) return phrase;
  const house = unit.kind === "row" ? "Row" : unit.kind === "col" ? "Column" : "Box";
  return `${phrase} in ${house} ${unit.index + 1}`;
}

export type Repair = {
  blocked: Verdict | null;
  entries: Grid;
  complete: boolean;
  forced: number;
  open: number;
};

function digitFits(givens: Grid, r: number, c: number, value: Digit): boolean {
  const trial = cloneGrid(givens);
  trial[r][c] = value;
  if (duplicateReport(trial)) return false;
  return solutions(trial, 1).length > 0;
}

/**
 * Fill `cells` from the clues. A unique scope overwrites wrong entries.
 * When the scope is not determined, wrong entries are removed or corrected
 * and empty undetermined cells are left alone.
 */
export function repairEntries(givens: Grid, entries: Grid, cells: Array<[number, number]>): Repair {
  const found = solutions(givens, 2);
  if (found.length === 0) {
    return { blocked: checkProgress(givens, emptyGrid()), entries, complete: false, forced: 0, open: 0 };
  }
  const targets = cells.filter(([r, c]) => givens[r][c] == null);
  const solved = found[0];
  if (targets.length === 0) {
    return { blocked: null, entries, complete: false, forced: 0, open: 0 };
  }
  if (found.length === 1) {
    const next = cloneGrid(entries);
    for (const [r, c] of targets) next[r][c] = solved[r][c];
    return { blocked: null, entries: next, complete: true, forced: targets.length, open: 0 };
  }

  const other = found[1];
  const forcedAt = targets.map(([r, c]) => {
    if (other[r][c] !== solved[r][c]) return false;
    const bans = emptyBans();
    bans[r][c] = 1 << (solved[r][c] - 1);
    return solutions(givens, 1, bans).length === 0;
  });
  const forced = forcedAt.filter(Boolean).length;
  const open = forcedAt.length - forced;
  const next = cloneGrid(entries);
  if (open === 0) {
    for (const [r, c] of targets) next[r][c] = solved[r][c];
    return { blocked: null, entries: next, complete: true, forced, open };
  }

  const dup = duplicateReport(mergeProgress(givens, entries));
  targets.forEach(([r, c], i) => {
    const current = entries[r][c];
    if (current == null) return;
    if (forcedAt[i]) {
      if (current !== solved[r][c]) next[r][c] = solved[r][c];
      return;
    }
    if ((dup && dup.wrong[r][c]) || !digitFits(givens, r, c, current)) next[r][c] = null;
  });
  return { blocked: null, entries: next, complete: false, forced, open };
}

export function checkFull(grid: Grid): Verdict {
  const dup = duplicateReport(grid);
  if (dup) {
    return { kind: "incorrect", reason: "duplicate", note: dup.note, wrong: dup.wrong, open: blankMask() };
  }
  if (solutions(grid, 1).length === 0) {
    return { kind: "incorrect", reason: "nosolution", note: "No solution", wrong: blankMask(), open: blankMask() };
  }
  const wrong = blankMask();
  let incomplete = false;
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] == null) {
        wrong[r][c] = true;
        incomplete = true;
      }
    }
  }
  if (incomplete) {
    return { kind: "incorrect", reason: "incomplete", note: "Empty cells", wrong, open: blankMask() };
  }
  return { kind: "correct", reason: null, wrong: blankMask(), open: blankMask() };
}

function valuePossible(givens: Grid, r: number, c: number, value: Digit, known: Digit): boolean {
  if (value === known) return true;
  const trial = cloneGrid(givens);
  trial[r][c] = value;
  if (anyMarked(conflictCells(trial))) return false;
  return solutions(trial, 1).length > 0;
}

function markCulprits(
  givens: Grid,
  cells: Array<[number, number]>,
  proposed: (Digit | null)[],
  wrong: boolean[][],
) {
  let found = false;
  for (let i = 0; i < cells.length; i++) {
    const [r, c] = cells[i];
    if (givens[r][c] != null || proposed[i] == null) continue;
    const trial = cloneGrid(givens);
    for (let j = 0; j < cells.length; j++) {
      if (j === i || proposed[j] == null) continue;
      const [rr, cc] = cells[j];
      trial[rr][cc] = proposed[j];
    }
    if (anyMarked(conflictCells(trial))) continue;
    if (solutions(trial, 1).length > 0) {
      wrong[r][c] = true;
      found = true;
    }
  }
  if (!found) {
    for (let i = 0; i < cells.length; i++) {
      const [r, c] = cells[i];
      if (givens[r][c] == null && proposed[i] != null) wrong[r][c] = true;
    }
  }
}

export function checkUnit(givens: Grid, entries: Grid, kind: UnitKind, index: number): Verdict {
  const verdict = judgeUnit(givens, entries, kind, index);
  const cells = unitCells(kind, index);
  const wrong = blankMask();
  const open = blankMask();
  for (const [r, c] of cells) {
    wrong[r][c] = verdict.wrong[r][c];
    open[r][c] = verdict.open[r][c];
  }
  return { ...verdict, wrong, open };
}

/**
 * Compare one filled unit with what the clues force.
 * A cell is settled when every completion of the clues agrees on it — the rest
 * of the grid does not have to be unique.
 */
function judgeUnit(givens: Grid, entries: Grid, kind: UnitKind, index: number): Verdict {
  const wrong = blankMask();
  const open = blankMask();
  const cells = unitCells(kind, index);
  const combined = mergeProgress(givens, entries);
  if (kind !== "cell") {
    const local = houseDuplicate(combined, kind, index);
    if (local) {
      return { kind: "incorrect", reason: "duplicate", note: local.note, wrong: spareClues(givens, local.wrong), open: blankMask() };
    }
  }
  const dup = duplicateReport(combined);
  const dupWrong = dup ? spareClues(givens, dup.wrong) : null;
  if (dup && dupWrong && cells.some(([r, c]) => dupWrong[r][c])) {
    return { kind: "incorrect", reason: "duplicate", note: dup.note, wrong: dupWrong, open: blankMask() };
  }
  if (solutions(givens, 1).length === 0) {
    return { kind: "incorrect", reason: "nosolution", note: "No solution", wrong: blankMask(), open: blankMask() };
  }
  if (countFilled(combined) === 81) {
    const full = checkFull(combined);
    if (full.kind === "correct") {
      return { kind: "correct", reason: null, wrong: blankMask(), open: blankMask() };
    }
    const unitWrong = blankMask();
    let any = false;
    for (const [r, c] of cells) {
      if (full.wrong[r][c]) {
        unitWrong[r][c] = true;
        any = true;
      }
    }
    if (!any) return { kind: "correct", reason: null, wrong: unitWrong, open: blankMask() };
    return {
      kind: "incorrect",
      reason: full.reason === "duplicate" ? "duplicate" : full.reason === "incomplete" ? "incomplete" : "mismatch",
      note: full.note,
      wrong: unitWrong,
      open: blankMask(),
    };
  }

  if (anyMarked(conflictCells(givens))) {
    markDeepContradiction(givens, wrong);
    return { kind: "contradiction", reason: null, wrong, open };
  }

  const found = solutions(givens, 1);
  if (found.length === 0) {
    markDeepContradiction(givens, wrong);
    return { kind: "contradiction", reason: null, wrong, open };
  }
  const solved = found[0];

  const proposed = cells.map(([r, c]) => givens[r][c] ?? entries[r][c]);
  const forced: (Digit | null)[] = cells.map(([r, c]) => {
    const value = solved[r][c];
    const bans = emptyBans();
    bans[r][c] = 1 << (value - 1);
    return solutions(givens, 1, bans).length === 0 ? value : null;
  });
  const allForced = forced.every((value) => value != null);

  if (allForced) {
    let incomplete = false;
    let mismatch = false;
    cells.forEach(([r, c], i) => {
      if (proposed[i] == null) {
        wrong[r][c] = true;
        incomplete = true;
      } else if (proposed[i] !== forced[i]) {
        wrong[r][c] = true;
        mismatch = true;
      }
    });
    if (!incomplete && !mismatch) {
      return { kind: "correct", reason: null, wrong: blankMask(), open };
    }
    return {
      kind: "incorrect",
      reason: incomplete && !mismatch ? "incomplete" : "mismatch",
      wrong,
      open,
    };
  }

  cells.forEach(([r, c], i) => {
    if (forced[i] == null && givens[r][c] == null) open[r][c] = true;
  });

  let incomplete = false;
  cells.forEach(([r, c], i) => {
    const value = proposed[i];
    if (value == null) {
      incomplete = true;
      wrong[r][c] = true;
      return;
    }
    if (givens[r][c] != null) return;
    if (forced[i] != null) {
      if (value !== forced[i]) wrong[r][c] = true;
      return;
    }
    if (!valuePossible(givens, r, c, value, solved[r][c])) wrong[r][c] = true;
  });

  const augmented = cloneGrid(givens);
  cells.forEach(([r, c], i) => {
    const value = proposed[i];
    if (value != null) augmented[r][c] = value;
  });

  const clashes = conflictCells(augmented);
  const clash = anyMarked(clashes);
  if (clash) {
    for (const [r, c] of cells) {
      if (clashes[r][c] && givens[r][c] == null) wrong[r][c] = true;
    }
  }

  const solvable = !incomplete && !clash && solutions(augmented, 1).length > 0;
  if (!solvable) {
    if (!anyMarked(wrong, cells)) markCulprits(givens, cells, proposed, wrong);
    const onlyBlanks = cells.every(([r, c], i) => proposed[i] != null || wrong[r][c]);
    const hasFilledWrong = cells.some(([r, c], i) => proposed[i] != null && wrong[r][c]);
    return {
      kind: "incorrect",
      reason: incomplete && !hasFilledWrong && onlyBlanks ? "incomplete" : "mismatch",
      wrong,
      open: blankMask(),
    };
  }

  return { kind: "ambiguous", reason: null, wrong: blankMask(), open };
}

function mergeProgress(givens: Grid, entries: Grid): Grid {
  const combined = cloneGrid(givens);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (combined[r][c] == null && entries[r][c] != null) combined[r][c] = entries[r][c];
    }
  }
  return combined;
}

function countFilled(grid: Grid): number {
  let n = 0;
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (grid[r][c] != null) n++;
  return n;
}

/**
 * Solution mode. Empty cells are reported first, and alone.
 * A finished grid keeps the previous checks: bad clues stay "no solution" or a
 * duplicate, and a wrong filled answer, with the clues themselves fine, is incorrect.
 */
export function checkSolution(givens: Grid, entries: Grid): Verdict {
  const combined = mergeProgress(givens, entries);
  if (countFilled(combined) < 81) {
    const wrong = blankMask();
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (combined[r][c] == null) wrong[r][c] = true;
    return { kind: "incorrect", reason: "incomplete", note: "Empty cells", wrong, open: blankMask() };
  }

  const clueDup = duplicateReport(givens);
  if (clueDup) {
    return { kind: "incorrect", reason: "duplicate", note: clueDup.note, wrong: clueDup.wrong, open: blankMask() };
  }
  const found = solutions(givens, 2);
  if (found.length === 0) {
    return { kind: "incorrect", reason: "nosolution", note: "No solution", wrong: blankMask(), open: blankMask() };
  }

  const dup = duplicateReport(combined);
  if (dup) {
    return { kind: "incorrect", reason: "duplicate", note: dup.note, wrong: spareClues(givens, dup.wrong), open: blankMask() };
  }

  if (found.length === 1) {
    const solved = found[0];
    const wrong = blankMask();
    let mismatch = false;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (givens[r][c] != null) continue;
        if (entries[r][c] !== solved[r][c]) {
          wrong[r][c] = true;
          mismatch = true;
        }
      }
    }
    if (mismatch) return { kind: "incorrect", reason: "mismatch", wrong, open: blankMask() };
    return { kind: "correct", reason: null, wrong: blankMask(), open: blankMask() };
  }

  return checkFull(combined);
}

export const NO_UNIQUE_SOLUTION = "Clues have no unique solution";

/**
 * Partial check. Empty cells are never wrong.
 * Unique clues are solved, and every entered digit that differs from that
 * solution is wrong, together with any duplicate. If the clues have no
 * solution or more than one, only duplicates are marked.
 */
export function checkProgress(givens: Grid, entries: Grid): Verdict {
  const wrong = blankMask();
  const open = blankMask();
  const combined = mergeProgress(givens, entries);

  // A finished grid is a sudoku in its own right. Clues are not required:
  // no house repeat means it is correct, and a repeat is the same error as
  // on any other partial check.
  if (countFilled(combined) === 81) {
    const fullDup = duplicateReport(combined);
    if (fullDup) {
      return { kind: "incorrect", reason: "duplicate", note: fullDup.note, wrong: spareClues(givens, fullDup.wrong), open };
    }
    return { kind: "correct", reason: null, wrong, open };
  }

  if (countFilled(givens) === 0 && countFilled(entries) === 0) {
    return { kind: "incorrect", reason: "incomplete", note: "Add clues to check", wrong, open };
  }

  const dup = duplicateReport(combined);
  const found = solutions(givens, 2);

  if (found.length !== 1) {
    if (dup) {
      return { kind: "incorrect", reason: "duplicate", note: dup.note, wrong: spareClues(givens, dup.wrong), open };
    }
    if (found.length === 0) {
      return { kind: "contradiction", reason: "nosolution", note: NO_UNIQUE_SOLUTION, wrong, open };
    }
    return { kind: "ambiguous", reason: null, note: NO_UNIQUE_SOLUTION, wrong, open };
  }

  const solved = found[0];
  const unfinished = countFilled(combined) < 81;
  const markMismatches = (into: boolean[][]) => {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (givens[r][c] != null || entries[r][c] == null) continue;
        if (entries[r][c] !== solved[r][c]) into[r][c] = true;
      }
    }
  };

  if (dup) {
    const marked = spareClues(givens, dup.wrong);
    markMismatches(marked);
    return { kind: "incorrect", reason: "duplicate", note: dup.note, wrong: marked, open };
  }

  markMismatches(wrong);
  if (!anyMarked(wrong)) {
    return { kind: "correct", reason: unfinished ? "incomplete" : null, wrong: blankMask(), open };
  }
  return { kind: "incorrect", reason: "mismatch", wrong, open };
}

const COUNT_WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** "Column 7", "Row 4", or "Box 3". Boxes are 1–9, left to right, top to bottom. */
export function houseName(kind: "row" | "col" | "box", index: number): string {
  if (kind === "row") return `Row ${index + 1}`;
  if (kind === "col") return `Column ${index + 1}`;
  return `Box ${index + 1}`;
}

type ConflictDetail = {
  kind: "row" | "col" | "box";
  index: number;
  digit: Digit;
  cells: Array<[number, number]>;
};

function conflictDetails(grid: Grid, include: (r: number, c: number) => boolean = () => true): ConflictDetail[] {
  const details: ConflictDetail[] = [];
  const named = new Set<string>();
  for (const kind of ["row", "col", "box"] as const) {
    for (let index = 0; index < 9; index++) {
      const buckets = new Map<Digit, Array<[number, number]>>();
      for (const [r, c] of unitCells(kind, index)) {
        const value = grid[r][c];
        if (value == null) continue;
        const list = buckets.get(value);
        if (list) list.push([r, c]);
        else buckets.set(value, [[r, c]]);
      }
      for (const [digit, cells] of [...buckets].sort((a, b) => a[0] - b[0])) {
        if (cells.length < 2 || !cells.some(([r, c]) => include(r, c))) continue;
        const key = `${digit}:${cells.map(([r, c]) => r * 9 + c).join(",")}`;
        if (named.has(key)) continue;
        named.add(key);
        details.push({ kind, index, digit, cells });
      }
    }
  }
  return details;
}

/**
 * One plain sentence per repeated digit, such as "Column 7 has two 7s."
 * Only repeats that touch a cell `include` accepts are named. A box repeat
 * whose cells are already named for a row or column is skipped.
 */
export function conflictLines(grid: Grid, include: (r: number, c: number) => boolean = () => true): string[] {
  return conflictDetails(grid, include).map(
    (detail) => `${houseName(detail.kind, detail.index)} has ${COUNT_WORDS[detail.cells.length]} ${detail.digit}s.`,
  );
}

/** Joins conflict sentences, keeping at most two and folding the rest into "+N more." */
export function conflictSummary(lines: string[]): string {
  if (lines.length <= 2) return lines.join(" ");
  return `${lines.slice(0, 2).join(" ")} +${lines.length - 2} more.`;
}

const SEVERAL_SOLUTIONS = "These clues allow more than one solution, so entries can't be checked yet.";
const CLUES_NO_SOLUTION = "These clues have no solution.";
const GRID_NO_SOLUTION = "This grid has no solution.";

function everyCell(): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) cells.push([r, c]);
  return cells;
}

function at(r: number, c: number): string {
  return `row ${r + 1}, column ${c + 1}`;
}

function wrongEntryLine(cells: Array<[number, number]>, entries: Grid): string {
  const digit = (r: number, c: number) => entries[r][c];
  const [r, c] = cells[0];
  if (cells.length === 1) return `The ${digit(r, c)} in ${at(r, c)} doesn't fit the solution.`;
  const [r2, c2] = cells[1];
  const pair = `The ${digit(r, c)} in ${at(r, c)} and the ${digit(r2, c2)} in ${at(r2, c2)} don't fit the solution.`;
  return cells.length === 2 ? pair : `${pair} +${cells.length - 2} more.`;
}

function emptyLine(cells: Array<[number, number]>): string {
  if (cells.length === 1) {
    const [r, c] = cells[0];
    return `Row ${r + 1}, column ${c + 1} is still empty.`;
  }
  if (cells.length === 2) {
    const [a, b] = cells;
    return `Row ${a[0] + 1}, column ${a[1] + 1} and row ${b[0] + 1}, column ${b[1] + 1} are still empty.`;
  }
  const rows = new Set(cells.map(([r]) => r));
  if (rows.size === 1) return `Row ${cells[0][0] + 1} has ${cells.length} empty cells.`;
  const cols = new Set(cells.map(([, c]) => c));
  if (cols.size === 1) return `Column ${cells[0][1] + 1} has ${cells.length} empty cells.`;
  const boxes = new Set(cells.map(([r, c]) => boxOf(r, c)));
  if (boxes.size === 1) return `${houseName("box", [...boxes][0])} has ${cells.length} empty cells.`;
  return `${cells.length} cells are still empty.`;
}

function emptyCellLine(r: number, c: number): string {
  return `Row ${r + 1}, column ${c + 1} is still empty.`;
}

function openUnitLine(kind: UnitKind, index: number): string {
  if (kind === "cell") {
    const r = Math.floor(index / 9);
    const c = index % 9;
    return `R${r + 1}C${c + 1}: several solutions`;
  }
  if (kind === "box") return `${houseName("box", index)}: several solutions`;
  if (kind === "row") return `Row ${index + 1}: several solutions`;
  return `Column ${index + 1}: several solutions`;
}

/**
 * One house per connected duplicate. The same cells are not listed again for a
 * second house, and a digit repeated in a row and a column is one group.
 * On Unit, the selected house wins when it contains the repeat.
 */
function oneConflictPerGroup(
  grid: Grid,
  include: (r: number, c: number) => boolean,
  prefer: { kind: "row" | "col" | "box"; index: number } | null = null,
): ConflictDetail[] {
  const rank = { row: 0, col: 1, box: 2 };
  const groups = listDuplicateGroups(grid)
    .map((group) => ({
      digit: group.digit,
      cells: group.cells.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    }))
    .filter((group) => group.cells.some(([r, c]) => include(r, c)))
    .sort((a, b) => a.cells[0][0] - b.cells[0][0] || a.cells[0][1] - b.cells[0][1] || a.digit - b.digit);
  const details: ConflictDetail[] = [];
  for (const group of groups) {
    const houses: ConflictDetail[] = [];
    for (const kind of ["row", "col", "box"] as const) {
      for (let index = 0; index < 9; index++) {
        const house = new Set(unitCells(kind, index).map(([r, c]) => r * 9 + c));
        const cells = group.cells.filter(([r, c]) => house.has(r * 9 + c));
        if (cells.length >= 2) houses.push({ kind, index, digit: group.digit, cells });
      }
    }
    if (houses.length === 0) continue;
    const preferred = prefer ? houses.find((house) => house.kind === prefer.kind && house.index === prefer.index) : undefined;
    const best =
      preferred ??
      houses.slice().sort((a, b) => b.cells.length - a.cells.length || rank[a.kind] - rank[b.kind] || a.index - b.index)[0];
    details.push(best);
  }
  return details;
}

function interleave(groups: string[][]): string[] {
  const out: string[] = [];
  const index = groups.map(() => 0);
  let added = true;
  while (added) {
    added = false;
    for (let i = 0; i < groups.length; i++) {
      if (index[i] < groups[i].length) {
        out.push(groups[i][index[i]]);
        index[i] += 1;
        added = true;
      }
    }
  }
  return out;
}

type CheckFacts = {
  early: string | null;
  mark: boolean[][];
  wrongs: Array<[number, number]>;
  empties: Array<[number, number]>;
  duplicateText: string[];
  details: ConflictDetail[];
};

function checkFacts(
  mode: "full" | "progress" | "unit",
  verdict: Verdict,
  unitKind: UnitKind,
  unitIndex: number,
  givens: Grid,
  entries: Grid,
): CheckFacts {
  const mark = blankMask();
  const done = (early: string | null, details: ConflictDetail[] = []): CheckFacts => ({
    early,
    mark,
    wrongs: [],
    empties: [],
    duplicateText: details.map(
      (detail) => `${houseName(detail.kind, detail.index)} has ${COUNT_WORDS[detail.cells.length]} ${detail.digit}s.`,
    ),
    details,
  });
  if (verdict.kind === "correct") {
    if (mode === "unit") return done("Correct");
    if (mode === "progress" && verdict.reason === "incomplete") return done("No mistakes");
    let finished = true;
    for (let r = 0; r < 9 && finished; r++) {
      for (let c = 0; c < 9; c++) if (givens[r][c] == null && entries[r][c] == null) finished = false;
    }
    return done(finished ? "Correct Sudoku" : "Correct");
  }
  if (verdict.note === NO_UNIQUE_SOLUTION) {
    return done(verdict.kind === "ambiguous" ? SEVERAL_SOLUTIONS : CLUES_NO_SOLUTION);
  }
  if (verdict.reason === "nosolution") {
    return done(solutions(givens, 1).length === 0 ? CLUES_NO_SOLUTION : GRID_NO_SOLUTION);
  }
  if (verdict.kind === "ambiguous") return done(openUnitLine(unitKind, unitIndex));
  if (verdict.kind === "contradiction") {
    const details = oneConflictPerGroup(givens, (r, c) => verdict.wrong[r][c]);
    const sentences = details.map(
      (detail) => `${houseName(detail.kind, detail.index)} has ${COUNT_WORDS[detail.cells.length]} ${detail.digit}s.`,
    );
    return done(sentences.length > 0 ? conflictSummary(sentences) : CLUES_NO_SOLUTION, details);
  }
  if (verdict.note === "All cells empty") return done("All cells empty");
  if (verdict.note === "Add clues to check") {
    return done(nothingEntered(givens, entries) ? "All cells empty" : "There are no clues yet, so entries can't be checked.");
  }

  const scope = mode === "unit" ? unitCells(unitKind, unitIndex) : everyCell();
  const inScope = (r: number, c: number) => scope.some(([sr, sc]) => sr === r && sc === c);
  const merged = cloneGrid(givens);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (merged[r][c] == null) merged[r][c] = entries[r][c];
  const clueClash = conflictCells(givens);
  const found = solutions(givens, 2);
  const unique = found.length === 1 ? found[0] : null;
  const wrongs: Array<[number, number]> = [];
  const explained = new Set<string>();
  const claim = (r: number, c: number) => {
    if (explained.has(`${r}-${c}`)) return;
    explained.add(`${r}-${c}`);
    wrongs.push([r, c]);
    mark[r][c] = true;
  };
  const editable = (r: number, c: number) => givens[r][c] == null && entries[r][c] != null;
  const identified = (r: number, c: number) => {
    if (unique) return entries[r][c] !== unique[r][c];
    const trial = cloneGrid(givens);
    trial[r][c] = entries[r][c]!;
    // A repeat with many solutions is a house line, not "doesn't match".
    if (anyMarked(conflictCells(trial))) return false;
    return solutions(trial, 1).length === 0;
  };
  // Name a cell once when every solution disagrees with it. An unfinished
  // Solution grid still leads with empty cells, and only names a filled digit
  // when that digit repeats.
  const dupCells = new Set<string>();
  if (verdict.reason === "incomplete") {
    for (const group of listDuplicateGroups(merged)) for (const [r, c] of group.cells) dupCells.add(`${r}-${c}`);
  }
  for (const [r, c] of scope) {
    if (!editable(r, c)) continue;
    if (verdict.reason === "incomplete" && !dupCells.has(`${r}-${c}`)) continue;
    if (identified(r, c)) claim(r, c);
  }

  const reportDuplicates = verdict.reason === "duplicate" || verdict.reason === "incomplete" || verdict.reason === "mismatch";
  const forGroups = cloneGrid(merged);
  for (const key of explained) {
    const [r, c] = key.split("-").map(Number);
    forGroups[r][c] = null;
  }
  if (mode === "unit") {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (givens[r][c] != null) continue;
        if (!inScope(r, c) || (unique && entries[r][c] != null && entries[r][c] === unique[r][c])) forGroups[r][c] = null;
      }
    }
  }
  const prefer = mode === "unit" && unitKind !== "cell" ? { kind: unitKind, index: unitIndex } : null;
  const details = reportDuplicates
    ? oneConflictPerGroup(forGroups, (r, c) => inScope(r, c) && (givens[r][c] == null || clueClash[r][c]), prefer)
    : [];
  for (const detail of details) {
    for (const [r, c] of detail.cells) {
      if (givens[r][c] == null || clueClash[r][c] || mode === "unit") mark[r][c] = true;
    }
  }
  const duplicateText = details.map(
    (detail) => `${houseName(detail.kind, detail.index)} has ${COUNT_WORDS[detail.cells.length]} ${detail.digit}s.`,
  );

  const empties: Array<[number, number]> = [];
  if (mode !== "progress" && verdict.reason === "incomplete") {
    for (const [r, c] of scope) {
      if (givens[r][c] == null && entries[r][c] == null) {
        empties.push([r, c]);
        mark[r][c] = true;
      }
    }
  } else if (mode !== "progress") {
    for (const [r, c] of scope) {
      if (verdict.wrong[r][c] && givens[r][c] == null && entries[r][c] == null) empties.push([r, c]);
    }
  }

  return { early: null, mark, wrongs, empties, duplicateText, details };
}

export type PartialError =
  | { kind: "miss"; r: number; c: number; digit: Digit }
  | { kind: "empty"; r: number; c: number }
  | { kind: "repeat"; house: "row" | "col" | "box"; index: number; digit: Digit; count: number };

export type PartialErrorLine = {
  text: string;
  cells: Array<[number, number]>;
  /** entry/repeat clear cells. dismiss drops the line and leaves the grid alone. */
  clear: "entry" | "repeat" | "dismiss" | "none";
};

/** One short list line, such as "R1C1: Doesn’t match the solution" or "Column 7: two 7s". */
export function formatPartialError(error: PartialError): string {
  if (error.kind === "miss") return `R${error.r + 1}C${error.c + 1}: Doesn’t match the solution`;
  if (error.kind === "empty") return `R${error.r + 1}C${error.c + 1}: empty`;
  const where = houseName(error.house, error.index);
  return `${where}: ${COUNT_WORDS[error.count] ?? error.count} ${error.digit}s`;
}

function earlyListLine(text: string): string {
  if (text === SEVERAL_SOLUTIONS) return "Clues have more than one solution";
  if (text === CLUES_NO_SOLUTION) return "Provided clues have no solution";
  if (text === GRID_NO_SOLUTION) return "Grid has no solution";
  if (text === "There are no clues yet, so entries can't be checked.") return "Add clues to check";
  if (text === "All cells empty") return "All cells empty";
  return text;
}

function nothingEntered(givens: Grid, entries: Grid): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) if (givens[r][c] != null || entries[r][c] != null) return false;
  }
  return true;
}

function collectPartialErrors(
  facts: CheckFacts,
  verdict: Verdict,
  givens: Grid,
  entries: Grid,
  mode: "full" | "progress" | "unit",
): PartialErrorLine[] {
  if (nothingEntered(givens, entries)) return [{ text: "All cells empty", cells: [], clear: "none" }];
  const lines: PartialErrorLine[] = [];
  const listed = new Set<number>();
  for (const detail of facts.details) {
    lines.push({
      text: formatPartialError({
        kind: "repeat",
        house: detail.kind,
        index: detail.index,
        digit: detail.digit,
        count: detail.cells.length,
      }),
      cells: detail.cells,
      clear: "repeat",
    });
    for (const [r, c] of detail.cells) listed.add(r * 9 + c);
  }
  for (const [r, c] of facts.wrongs) {
    const digit = entries[r][c];
    if (digit == null) continue;
    lines.push({ text: formatPartialError({ kind: "miss", r, c, digit }), cells: [[r, c]], clear: "entry" });
    listed.add(r * 9 + c);
  }
  const blanks = facts.empties.slice();
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (listed.has(r * 9 + c) || givens[r][c] != null || entries[r][c] != null || !verdict.wrong[r][c]) continue;
      if (blanks.some(([br, bc]) => br === r && bc === c)) continue;
      blanks.push([r, c]);
    }
  }
  if ((mode === "full" || mode === "unit") && blanks.length > 1) {
    lines.push({ text: "Empty cells", cells: blanks, clear: "dismiss" });
  } else {
    for (const [r, c] of blanks) {
      lines.push({ text: formatPartialError({ kind: "empty", r, c }), cells: [[r, c]], clear: "dismiss" });
    }
  }
  if (lines.length === 0 && facts.early) lines.push({ text: earlyListLine(facts.early), cells: [], clear: "none" });
  return lines;
}

/**
 * Cells that stay tinted for the lines still on screen. A dismissed line is
 * omitted by the caller, so its cells lose the tint. A repeated clue stays
 * untinted unless the clues clash with each other, or Unit needs the given
 * to show where the repeat is.
 */
export function highlightedByErrors(
  lines: PartialErrorLine[],
  givens: Grid,
  mode: "full" | "progress" | "unit",
): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const givensInLine = line.cells.filter(([r, c]) => givens[r][c] != null).length;
    for (const [r, c] of line.cells) {
      const key = `${r}-${c}`;
      if (seen.has(key)) continue;
      const given = givens[r][c] != null;
      if (given && mode !== "unit" && givensInLine < 2) continue;
      seen.add(key);
      cells.push([r, c]);
    }
  }
  return cells;
}

/** Drop a dismissed line. The grid stays; highlights follow the lines that remain. */
export function dismissErrorLine(lines: PartialErrorLine[], index: number): PartialErrorLine[] {
  const line = lines[index];
  if (!line || line.clear !== "dismiss") return lines;
  return lines.filter((_, i) => i !== index);
}

/**
 * The box is visible only on Partial, after a check, and only when that check found lines.
 * Passing checks, other modes, and a cleared result leave the area blank.
 */
export function partialErrorListVisible(_mode: "full" | "progress" | "unit", checked: boolean, lineCount: number): boolean {
  return checked && lineCount > 0;
}

/**
 * Cells a click on this line should empty. Clues are never included.
 * A duplicate clears entries that miss the unique solution. With no unique solution,
 * every non-clue entry in the line is cleared. An entry that matches the solution stays.
 */
export function cellsToClear(line: Pick<PartialErrorLine, "clear" | "cells">, givens: Grid, entries: Grid): Array<[number, number]> {
  const editable = line.cells.filter(([r, c]) => givens[r][c] == null && entries[r][c] != null);
  if (line.clear === "none" || line.clear === "dismiss" || editable.length === 0) return [];
  if (line.clear === "entry") return editable;
  const found = solutions(givens, 2);
  if (found.length !== 1) return editable;
  const solved = found[0];
  return editable.filter(([r, c]) => entries[r][c] !== solved[r][c]);
}

/** "Clear R1C1", or a short list when one line clears several cells. */
export function clearLabel(cells: Array<[number, number]>): string {
  const names = cells.map(([r, c]) => `R${r + 1}C${c + 1}`);
  if (names.length === 0) return "";
  if (names.length === 1) return `Clear ${names[0]}`;
  if (names.length === 2) return `Clear ${names[0]} and ${names[1]}`;
  return `Clear ${names[0]}, ${names[1]}, and ${names.length - 2} more`;
}

/** History row. Success stays as the banner; problems use the short list lines. */
export function checkHistoryTitle(text: string, errors: Array<{ text: string }>): string {
  if (errors.length === 0) return text;
  if (errors.length === 1) return errors[0].text;
  if (errors.length === 2) return `${errors[0].text}. ${errors[1].text}`;
  return `${errors[0].text}. ${errors[1].text}. +${errors.length - 2} more`;
}

/**
 * Banner under the grid. Only success lines stay there. Every problem is the side list.
 */
export function visibleBanner(_mode: "full" | "progress" | "unit", text: string | null): string | null {
  if (text === "Correct" || text === "Correct Sudoku" || text === "No mistakes" || text === "Solved") return text;
  return null;
}

/**
 * Lines for the error list on every tab. An empty array is a passing check.
 */
export function partialErrorLines(
  mode: "full" | "progress" | "unit",
  verdict: Verdict | null,
  givens: Grid,
  entries: Grid,
  unitKind: UnitKind = "row",
  unitIndex = 0,
): PartialErrorLine[] {
  if (!verdict || verdict.kind === "correct") return [];
  return collectPartialErrors(checkFacts(mode, verdict, unitKind, unitIndex, givens, entries), verdict, givens, entries, mode);
}

/**
 * The check banner, and the entered cells to outline.
 * Success text is unchanged. Everything else names the digit and the cell.
 * `errors` is the Partial list; it is empty in the other modes.
 */
export function presentVerdict(
  mode: "full" | "progress" | "unit",
  verdict: Verdict,
  unitKind: UnitKind,
  unitIndex: number,
  givens: Grid,
  entries: Grid,
): { text: string; mark: boolean[][]; errors: PartialErrorLine[] } {
  const facts = checkFacts(mode, verdict, unitKind, unitIndex, givens, entries);
  const errors = verdict.kind !== "correct" ? collectPartialErrors(facts, verdict, givens, entries, mode) : [];
  if (mode === "unit" && errors.length === 0 && (verdict.kind === "correct" || !facts.early)) {
    return { text: "Correct", mark: blankMask(), errors: [] };
  }
  if (facts.early) return { text: facts.early, mark: facts.mark, errors };
  const { mark, wrongs, empties, duplicateText } = facts;
  if (duplicateText.length === 0 && wrongs.length > 0 && empties.length === 0) return { text: wrongEntryLine(wrongs, entries), mark, errors };
  if (duplicateText.length === 0 && empties.length > 0 && wrongs.length === 0) return { text: emptyLine(empties), mark, errors };
  const parts = interleave([
    duplicateText,
    wrongs.map(([r, c]) => `The ${entries[r][c]} in ${at(r, c)} doesn't fit the solution.`),
    empties.map(([r, c]) => emptyCellLine(r, c)),
  ]);
  if (parts.length > 0) return { text: conflictSummary(parts), mark, errors };
  if (verdict.note && verdict.note !== "Empty cells" && verdict.note !== "No solution") return { text: verdict.note, mark, errors };
  return { text: CLUES_NO_SOLUTION, mark, errors };
}
