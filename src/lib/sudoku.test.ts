import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EXAMPLE_CLUES,
  NO_UNIQUE_SOLUTION,
  advanceInCells,
  advancePastClues,
  arrowStep,
  applyAnswerClue,
  blankMask,
  releaseAnswerClue,
  checkFull,
  checkProgress,
  checkSolution,
  cellsToClear,
  checkUnit,
  clearAnswerClue,
  clearLabel,
  cloneGrid,
  conflictLines,
  conflictSummary,
  digitFromCode,
  emptyGrid,
  emptyResult,
  formatPuzzle,
  gridFromDigits,
  parseDigits,
  parsePuzzle,
  dismissErrorLine,
  formatPartialError,
  highlightedByErrors,
  partialErrorLines,
  partialErrorListVisible,
  visibleBanner,
  checkHistoryTitle,
  presentVerdict,
  repairEntries,
  solutions,
  stepPastClues,
  unitCells,
  type Digit,
  type Grid,
} from "./sudoku.ts";

function clues(): Grid {
  return gridFromDigits(parseDigits(EXAMPLE_CLUES));
}

describe("sudoku checker", () => {
  it("solves the sample clues uniquely", () => {
    const started = Date.now();
    const found = solutions(clues(), 2);
    const elapsed = Date.now() - started;
    assert.equal(found.length, 1);
    assert.ok(elapsed < 500, `solve took ${elapsed}ms`);
    assert.deepEqual(
      found[0][0],
      [5, 3, 4, 6, 7, 8, 9, 1, 2],
    );
  });

  it("accepts a finished valid grid and rejects a broken one", () => {
    const solved = solutions(clues(), 1)[0] as Grid;
    assert.equal(checkFull(solved).kind, "correct");

    const broken = cloneGrid(solved);
    broken[0][2] = 5;
    const verdict = checkFull(broken);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.note, "Duplicate 5 in Row 1");
    assert.equal(verdict.wrong[0][2], true);
    assert.equal(verdict.wrong[0][0], true);
    assert.equal(verdict.wrong[1][0], false);
  });

  it("marks an unfinished grid incorrect without blaming filled cells", () => {
    const solved = solutions(clues(), 1)[0] as Grid;
    const partial = cloneGrid(solved);
    partial[8][8] = null;
    const verdict = checkFull(partial);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "incomplete");
    assert.equal(verdict.wrong[8][8], true);
    assert.equal(verdict.wrong[0][0], false);
  });

  it("checks a single row, column, and box against the clues", () => {
    const solved = solutions(clues(), 1)[0];
    const givens = clues();
    const entries = gridFromDigits([]);
    for (const [r, c] of [
      [0, 2],
      [0, 3],
      [0, 5],
      [0, 6],
      [0, 7],
      [0, 8],
    ] as Array<[number, number]>) {
      entries[r][c] = solved[r][c];
    }
    assert.equal(checkUnit(givens, entries, "row", 0).kind, "correct");

    const column = gridFromDigits([]);
    for (let r = 0; r < 9; r++) if (givens[r][0] == null) column[r][0] = solved[r][0];
    assert.equal(checkUnit(givens, column, "col", 0).kind, "correct");

    const box = gridFromDigits([]);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) if (givens[r][c] == null) box[r][c] = solved[r][c];
    }
    assert.equal(checkUnit(givens, box, "box", 0).kind, "correct");
  });

  it("highlights only the cells that differ from the forced line", () => {
    const solved = solutions(clues(), 1)[0];
    const entries = gridFromDigits([]);
    for (let c = 0; c < 9; c++) entries[0][c] = solved[0][c];
    entries[0][3] = 1 as Digit;
    const verdict = checkUnit(clues(), entries, "row", 0);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.note, "Duplicate 1 in Row 1");
    assert.equal(verdict.wrong[0][3], true);
    assert.equal(verdict.wrong[0][7], true);
    assert.equal(verdict.wrong[1][3], false);
    assert.equal(
      verdict.wrong.flat().filter(Boolean).length,
      2,
    );
  });

  it("accepts every unit of a finished valid grid with no separate clues", () => {
    const solved = solutions(clues(), 1)[0];
    const entries = solved.map((row) => row.slice()) as Grid;
    const empty = gridFromDigits([]);
    assert.equal(checkUnit(empty, entries, "row", 4).kind, "correct");
    assert.equal(checkUnit(empty, entries, "col", 7).kind, "correct");
    assert.equal(checkUnit(empty, entries, "box", 8).kind, "correct");
    assert.equal(checkUnit(empty, entries, "cell", 40).kind, "correct");
  });

  it("says a valid but unforced row is not settled", () => {
    const entries = gridFromDigits([]);
    for (let c = 0; c < 9; c++) entries[0][c] = (c + 1) as Digit;
    const started = Date.now();
    const verdict = checkUnit(gridFromDigits([]), entries, "row", 0);
    const elapsed = Date.now() - started;
    assert.equal(verdict.kind, "ambiguous");
    assert.ok(verdict.open[0].every(Boolean));
    assert.ok(elapsed < 1000, `empty-grid unit check took ${elapsed}ms`);
  });

  it("rejects a row the clues make impossible", () => {
    const entries = gridFromDigits([]);
    for (let c = 0; c < 9; c++) entries[0][c] = (c + 1) as Digit;
    entries[0][2] = 5;
    const verdict = checkUnit(clues(), entries, "row", 0);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.wrong[0][2], true);
  });

  it("says unsolvable clues have no unique solution when nothing repeats", () => {
    const givens = gridFromDigits([]);
    for (let c = 0; c < 8; c++) givens[0][c] = (c + 1) as Digit;
    givens[1][8] = 9;
    const verdict = checkProgress(givens, gridFromDigits([]));
    assert.equal(verdict.reason, "nosolution");
    assert.equal(verdict.note, NO_UNIQUE_SOLUTION);
    assert.equal(verdict.wrong.some((row) => row.some(Boolean)), false);
  });

  it("flags a partial entry that misses the solution even when it does not repeat", () => {
    const solved = solutions(clues(), 1)[0];
    const entries = gridFromDigits([]);
    entries[0][2] = 1;
    entries[0][5] = solved[0][5];
    const verdict = checkProgress(clues(), entries);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "mismatch");
    assert.equal(verdict.wrong[0][2], true);
    assert.equal(verdict.wrong[0][5], false);
    assert.equal(verdict.wrong[0][3], false);
    assert.equal(verdict.wrong.flat().filter(Boolean).length, 1);
  });

  it("flags solution misses and duplicates together on a partial grid", () => {
    const entries = gridFromDigits([]);
    entries[0][8] = 4;
    entries[0][3] = 1;
    const verdict = checkProgress(clues(), entries);
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.wrong[0][8], true);
    assert.equal(verdict.wrong[0][3], true);
    assert.equal(verdict.wrong[1][3], false);
    assert.equal(verdict.wrong[0][2], false);
  });

  it("does not grade partial entries against one of several solutions", () => {
    const givens = clues();
    givens[2][2] = null;
    const entries = gridFromDigits([]);
    entries[2][2] = 4;
    const verdict = checkProgress(givens, entries);
    assert.equal(solutions(givens, 2).length, 2);
    assert.equal(verdict.kind, "ambiguous");
    assert.equal(verdict.note, NO_UNIQUE_SOLUTION);
    assert.equal(verdict.wrong.some((row) => row.some(Boolean)), false);
    assert.equal(verdict.wrong[2][2], false);
  });

  it("still reports duplicates when partial clues are not unique", () => {
    const givens = clues();
    givens[2][2] = null;
    const entries = gridFromDigits([]);
    entries[0][2] = 5;
    const verdict = checkProgress(givens, entries);
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.note, "Duplicate 5 in Row 1");
    assert.equal(verdict.wrong[0][0], false);
    assert.equal(verdict.wrong[0][2], true);
    assert.equal(verdict.wrong[2][2], false);
  });

  it("reports an entered duplicate when the clues themselves have no solution", () => {
    const givens = gridFromDigits([]);
    for (let c = 0; c < 8; c++) givens[0][c] = (c + 1) as Digit;
    givens[1][8] = 9;
    const entries = gridFromDigits([]);
    entries[3][0] = 4;
    entries[3][1] = 4;
    const verdict = checkProgress(givens, entries);
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.note, "Duplicate 4 in Row 4");
    assert.equal(verdict.wrong[3][0], true);
    assert.equal(verdict.wrong[3][1], true);
  });

  it("skips clues when moving through answers and stays put at a wall of clues", () => {
    const givens = emptyGrid();
    givens[0][1] = 5;
    givens[0][2] = 3;
    givens[1][0] = 6;
    assert.deepEqual(advancePastClues(givens, 0, 0, 1), [0, 3]);
    assert.deepEqual(advancePastClues(givens, 0, 8, 1), [1, 1]);
    assert.deepEqual(advancePastClues(givens, 0, 3, -1), [0, 0]);
    assert.deepEqual(stepPastClues(givens, 0, 0, 0, 1), [0, 3]);
    assert.deepEqual(stepPastClues(givens, 0, 0, 0, -1), [0, 0]);
    assert.deepEqual(stepPastClues(givens, 0, 3, -1, 0), [0, 3]);
    assert.deepEqual(stepPastClues(givens, 1, 1, 0, -1), [1, 1]);
    const full = emptyGrid();
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) full[r][c] = 1;
    assert.deepEqual(advancePastClues(full, 4, 4, 1), [4, 4]);
    assert.deepEqual(advanceInCells(givens, unitCells("row", 0), 0, 0, 1), [0, 3]);
    assert.deepEqual(advanceInCells(givens, unitCells("row", 0), 0, 8, 1), [0, 0]);
    assert.deepEqual(advanceInCells(givens, unitCells("box", 0), 0, 0, 1), [1, 1]);
  });

  it("wraps left and right one cell at a time and lands on clues", () => {
    for (const placing of ["clues", "answers"] as const) {
      assert.deepEqual(arrowStep(0, 8, "ArrowRight", placing), [1, 0]);
      assert.deepEqual(arrowStep(8, 8, "ArrowRight", placing), [0, 0]);
      assert.deepEqual(arrowStep(1, 0, "ArrowLeft", placing), [0, 8]);
      assert.deepEqual(arrowStep(0, 0, "ArrowLeft", placing), [8, 8]);
      assert.deepEqual(arrowStep(0, 3, "ArrowRight", placing), [0, 4]);
      assert.deepEqual(arrowStep(4, 1, "ArrowLeft", placing), [4, 0]);
    }
    assert.deepEqual(arrowStep(0, 0, "ArrowUp", "clues"), [8, 0]);
    assert.deepEqual(arrowStep(8, 4, "ArrowDown", "clues"), [0, 4]);
    assert.deepEqual(arrowStep(3, 3, "ArrowDown", "clues"), [4, 3]);
    assert.deepEqual(arrowStep(0, 0, "ArrowUp", "answers"), [0, 0]);
    assert.deepEqual(arrowStep(8, 8, "ArrowDown", "answers"), [8, 8]);
    assert.deepEqual(arrowStep(4, 1, "ArrowUp", "answers"), [3, 1]);
    assert.deepEqual(arrowStep(4, 1, "ArrowDown", "answers"), [5, 1]);

    const givens = emptyGrid();
    givens[0][7] = 4;
    givens[0][8] = 9;
    givens[1][0] = 6;
    givens[8][8] = 2;
    assert.deepEqual(arrowStep(0, 6, "ArrowRight", "answers"), [0, 7]);
    assert.deepEqual(arrowStep(0, 7, "ArrowRight", "answers"), [0, 8]);
    assert.deepEqual(arrowStep(1, 1, "ArrowLeft", "answers"), [1, 0]);
    assert.deepEqual(arrowStep(8, 7, "ArrowRight", "answers"), [8, 8]);
    assert.deepEqual(arrowStep(0, 0, "ArrowLeft", "answers"), [8, 8]);
    assert.deepEqual(arrowStep(0, 0, "ArrowDown", "answers"), [1, 0]);
    assert.deepEqual(arrowStep(2, 0, "ArrowUp", "answers"), [1, 0]);
    assert.deepEqual(advancePastClues(givens, 0, 6, 1), [1, 1]);
    assert.deepEqual(advancePastClues(givens, 1, 1, -1), [0, 6]);
    assert.deepEqual(advancePastClues(givens, 8, 7, 1), [0, 0]);
  });

  it("reads a digit from the physical key, including the numpad", () => {
    assert.equal(digitFromCode("Digit1"), 1);
    assert.equal(digitFromCode("Digit9"), 9);
    assert.equal(digitFromCode("Numpad5"), 5);
    assert.equal(digitFromCode("Digit0"), null);
    assert.equal(digitFromCode("Numpad0"), null);
    assert.equal(digitFromCode("Digit"), null);
    assert.equal(digitFromCode("Key1"), null);
    assert.equal(digitFromCode("!"), null);
    assert.equal(digitFromCode("1"), null);
  });

  it("places a shift-digit as a clue, converting or replacing what is there", () => {
    const givens = emptyGrid();
    const entries = emptyGrid();
    entries[0][0] = 4;
    givens[0][2] = 7;
    const converted = applyAnswerClue(givens, entries, 0, 0, 5);
    assert.equal(converted.changed, true);
    assert.equal(converted.givens[0][0], 5);
    assert.equal(converted.entries[0][0], null);
    assert.equal(converted.entries[0][1], null);
    const replaced = applyAnswerClue(converted.givens, converted.entries, 0, 2, 3);
    assert.equal(replaced.givens[0][2], 3);
    assert.equal(replaced.entries[0][2], null);
    const same = applyAnswerClue(replaced.givens, replaced.entries, 0, 2, 3);
    assert.equal(same.changed, false);
    assert.equal(same.givens, replaced.givens);
    const removed = clearAnswerClue(replaced.givens, 0, 2);
    assert.equal(removed.changed, true);
    assert.equal(removed.givens[0][2], null);
    assert.equal(clearAnswerClue(removed.givens, 0, 2).changed, false);
    givens[0][1] = 8;
    const placed = applyAnswerClue(givens, entries, 0, 0, 5);
    assert.deepEqual(advancePastClues(placed.givens, 0, 0, 1), [0, 3]);
  });

  it("turns a clue back into the same answer", () => {
    const givens = emptyGrid();
    const entries = emptyGrid();
    givens[0][0] = 4;
    entries[1][1] = 2;
    const released = releaseAnswerClue(givens, entries, 0, 0);
    assert.equal(released.changed, true);
    assert.equal(released.givens[0][0], null);
    assert.equal(released.entries[0][0], 4);
    assert.equal(released.entries[1][1], 2);
    assert.notEqual(released.givens, givens);
    assert.notEqual(released.entries, entries);
    const again = releaseAnswerClue(released.givens, released.entries, 0, 0);
    assert.equal(again.changed, false);
    assert.equal(again.givens, released.givens);
    assert.equal(checkProgress(released.givens, released.entries).note, NO_UNIQUE_SOLUTION);
    const restored = applyAnswerClue(released.givens, released.entries, 0, 0, 4);
    assert.equal(restored.givens[0][0], 4);
    assert.equal(restored.entries[0][0], null);
  });

  it("flags contradictory clues", () => {
    const givens = gridFromDigits([]);
    givens[0][0] = 5;
    givens[0][1] = 5;
    const verdict = checkUnit(givens, gridFromDigits([]), "row", 0);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.note, "Duplicate 5 in Row 1");
    assert.equal(verdict.wrong[0][0], true);
    assert.equal(verdict.wrong[0][1], true);
  });

  it("treats a half-filled forced row as incomplete", () => {
    const solved = solutions(clues(), 1)[0];
    const entries = gridFromDigits([]);
    entries[0][2] = solved[0][2];
    const verdict = checkUnit(clues(), entries, "row", 0);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "incomplete");
    assert.equal(verdict.wrong[0][2], false);
    assert.equal(verdict.wrong[0][3], true);
  });

  it("marks only the wrong digits in an unfinished grid", () => {
    const solved = solutions(clues(), 1)[0];
    const entries = gridFromDigits([]);
    entries[0][2] = solved[0][2];
    entries[0][3] = 1;
    entries[4][4] = solved[4][4];
    const verdict = checkProgress(clues(), entries);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.note, "Duplicate 1 in Box 2");
    assert.equal(verdict.wrong[0][3], true);
    assert.equal(verdict.wrong[1][3], false);
    assert.equal(verdict.wrong[0][2], false);
    assert.equal(verdict.wrong[4][4], false);
  });

  it("calls a partial grid with no clues an error", () => {
    const verdict = checkProgress(gridFromDigits([]), gridFromDigits([]));
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "incomplete");
    assert.equal(verdict.note, "Add clues to check");
    assert.equal(verdict.wrong.some((row) => row.some(Boolean)), false);
  });

  it("ignores blank answers when partial clues are present", () => {
    const verdict = checkProgress(clues(), gridFromDigits([]));
    assert.equal(verdict.kind, "correct");
    assert.equal(verdict.reason, "incomplete");
    assert.equal(verdict.wrong.some((row) => row.some(Boolean)), false);
  });

  it("accepts a partial grid that still matches the clues", () => {
    const solved = solutions(clues(), 1)[0];
    const entries = gridFromDigits([]);
    entries[0][2] = solved[0][2];
    entries[8][0] = solved[8][0];
    const verdict = checkProgress(clues(), entries);
    assert.equal(verdict.kind, "correct");
    assert.equal(verdict.reason, "incomplete");
    assert.equal(verdict.wrong.flat().some(Boolean), false);
  });

  it("flags duplicate entries in an unfinished grid before calling it empty", () => {
    const entries = gridFromDigits([]);
    entries[0][0] = 5;
    entries[0][4] = 5;
    const verdict = checkFull(entries);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.note, "Duplicate 5 in Row 1");
    assert.equal(verdict.wrong[0][0], true);
    assert.equal(verdict.wrong[0][4], true);
    assert.equal(verdict.wrong[0][1], false);
  });

  it("flags a duplicate inside a unit and calls a blank unit incomplete", () => {
    const entries = gridFromDigits([]);
    entries[2][0] = 4;
    entries[2][5] = 4;
    const duplicate = checkUnit(gridFromDigits([]), entries, "row", 2);
    assert.equal(duplicate.reason, "duplicate");
    assert.equal(duplicate.note, "Duplicate 4 in Row 3");
    assert.equal(duplicate.wrong[2][0], true);
    assert.equal(duplicate.wrong[2][5], true);
    const other = checkUnit(gridFromDigits([]), entries, "row", 0);
    assert.notEqual(other.reason, "duplicate");
    assert.equal(other.wrong[2][0], false);
    assert.equal(other.wrong[2][5], false);

    const partial = gridFromDigits([]);
    partial[0][0] = 1;
    partial[0][1] = 2;
    const incomplete = checkUnit(gridFromDigits([]), partial, "row", 0);
    assert.equal(incomplete.reason, "incomplete");
    assert.notEqual(incomplete.reason, "duplicate");
    assert.equal(incomplete.wrong[0][0], false);
    assert.equal(incomplete.wrong[0][2], true);
  });

  it("says an unfinished impossible grid has no solution", () => {
    const givens = gridFromDigits([]);
    for (let c = 0; c < 8; c++) givens[0][c] = (c + 1) as Digit;
    givens[1][8] = 9;
    const verdict = checkFull(givens);
    assert.equal(verdict.reason, "nosolution");
    assert.equal(verdict.note, "No solution");
    assert.equal(verdict.wrong.some((row) => row.some(Boolean)), false);
  });

  it("parses and formats an 81-cell puzzle string", () => {
    const parsed = parsePuzzle("53. .7\n6...195");
    assert.equal(parsed.ok, false);
    if (!parsed.ok) assert.match(parsed.error, /81/);

    const bad = parsePuzzle(`${"1".repeat(80)}x`);
    assert.equal(bad.ok, false);

    const text = EXAMPLE_CLUES;
    const good = parsePuzzle(`  ${text.slice(0, 40)}\n${text.slice(40)}  `);
    assert.equal(good.ok, true);
    if (good.ok) {
      const grid = gridFromDigits(good.digits);
      assert.equal(grid[0][0], 5);
      assert.equal(formatPuzzle(grid).length, 81);
    }

    const blanks = parsePuzzle(`${"0".repeat(40)}.${".".repeat(40)}`);
    assert.equal(blanks.ok, true);
    if (blanks.ok) assert.equal(blanks.digits[0], null);

    const clash = parsePuzzle(`${"55"}${"0".repeat(79)}`);
    assert.equal(clash.ok, false);
    if (!clash.ok) assert.equal(clash.error, "Clues in R1C1 and R1C2 conflict");
  });

  it("reports only empty cells in solution mode until the grid is full", () => {
    const givens = clues();
    const solved = solutions(givens, 1)[0];
    const entries = gridFromDigits([]);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = solved[r][c];
    }
    entries[8][0] = null;
    entries[0][2] = 1;
    entries[0][3] = 5;
    const one = checkSolution(givens, entries);
    assert.equal(one.kind, "incorrect");
    assert.equal(one.reason, "incomplete");
    assert.equal(one.note, "Empty cells");
    assert.equal(one.wrong[8][0], true);
    assert.equal(one.wrong[0][2], false);
    assert.equal(one.wrong[0][3], false);
    assert.equal(one.wrong[0][0], false);
    assert.equal(one.wrong.flat().filter(Boolean).length, 1);

    entries[8][1] = null;
    const several = checkSolution(givens, entries);
    assert.equal(several.reason, "incomplete");
    assert.equal(several.wrong[8][0], true);
    assert.equal(several.wrong[8][1], true);
    assert.equal(several.wrong[0][2], false);
    assert.equal(several.wrong[0][3], false);
    assert.equal(several.wrong[0][0], false);
    assert.equal(several.wrong.flat().filter(Boolean).length, 2);

    const cluesOnly = checkSolution(givens, gridFromDigits([]));
    assert.equal(cluesOnly.reason, "incomplete");
    assert.equal(cluesOnly.wrong.flat().filter(Boolean).length, 81 - givens.flat().filter((cell) => cell != null).length);
    assert.equal(cluesOnly.wrong[0][0], false);
    assert.equal(cluesOnly.wrong[0][2], true);

    entries[8][0] = solved[8][0];
    entries[8][1] = solved[8][1];
    const filled = checkSolution(givens, entries);
    assert.equal(filled.reason, "duplicate");
    assert.equal(filled.note, "Duplicate 5 in Row 1");
    assert.equal(filled.wrong[0][0], false);
    assert.equal(filled.wrong[0][3], true);
    assert.equal(filled.wrong[8][0], false);

    entries[0][2] = solved[0][2];
    entries[0][3] = solved[0][3];
    const correct = checkSolution(givens, entries);
    assert.equal(correct.kind, "correct");
    assert.equal(correct.reason, null);
    assert.equal(correct.wrong.some((row) => row.some(Boolean)), false);
  });

  it("does not report clue conflicts in solution mode while any cell is empty", () => {
    const givens = gridFromDigits([]);
    givens[0][0] = 5;
    givens[0][1] = 5;
    const open = checkSolution(givens, gridFromDigits([]));
    assert.equal(open.reason, "incomplete");
    assert.notEqual(open.reason, "duplicate");
    assert.equal(open.wrong[0][0], false);
    assert.equal(open.wrong[0][1], false);
    assert.equal(open.wrong[0][2], true);
    assert.equal(open.wrong.flat().filter(Boolean).length, 79);

    const entries = gridFromDigits([]);
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = 1;
    const filled = checkSolution(givens, entries);
    assert.equal(filled.reason, "duplicate");
    assert.equal(filled.wrong[0][0], true);
    assert.equal(filled.wrong[0][1], true);
  });

  it("still grades a wrong filled answer once solution mode has no empty cells", () => {
    const puzzle = "003020600900305001001806400008102900700000008006708200002609500800203009005010300";
    const givens = gridFromDigits(parseDigits(puzzle));
    const solved = solutions(givens, 1)[0];
    const entries = gridFromDigits([]);
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = solved[r][c];
    entries[0][0] = 5;
    const verdict = checkSolution(givens, entries);
    assert.equal(verdict.kind, "incorrect");
    assert.notEqual(verdict.reason, "incomplete");
    assert.notEqual(verdict.reason, "nosolution");
    assert.equal(verdict.wrong[0][0], true);
    assert.equal(verdict.wrong.some((row) => row.some(Boolean)), true);

    entries[0][0] = solved[0][0];
    const correct = checkSolution(givens, entries);
    assert.equal(correct.kind, "correct");
  });

  it("reports a duplicate in a partial grid that has no clues", () => {
    const entries = gridFromDigits([]);
    entries[0][0] = 5;
    entries[0][4] = 5;
    entries[1][0] = 3;
    const verdict = checkProgress(gridFromDigits([]), entries);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.wrong[0][0], true);
    assert.equal(verdict.wrong[0][4], true);
    assert.equal(verdict.wrong[1][0], false);
    const lines = partialErrorLines("progress", verdict, emptyGrid(), entries);
    assert.deepEqual(lines.map((line) => line.text), ["Row 1: two 5s"]);
  });

  it("names a box clash as the box, even when those cells share a column", () => {
    const givens = clues();
    const entries = gridFromDigits([]);
    entries[2][0] = 5;
    const box = checkUnit(givens, entries, "box", 0);
    assert.equal(box.reason, "duplicate");
    assert.equal(box.note, "Duplicate 5 in Box 1");
    assert.equal(box.wrong[0][0], false);
    assert.equal(box.wrong[2][0], true);
    assert.equal(box.wrong[0][2], false);
    assert.equal(checkUnit(givens, entries, "col", 0).note, "Duplicate 5 in Column 1");
    assert.equal(checkProgress(givens, entries).note, "Duplicate 5 in Column 1");
  });

  it("uses a singular empty-cell line only when one cell is empty", () => {
    assert.equal(emptyResult(1), "1 empty cell");
    assert.equal(emptyResult(2), "Empty cells");
    assert.equal(emptyResult(1, { kind: "row", index: 0 }), "1 empty cell in Row 1");
    assert.equal(emptyResult(4, { kind: "col", index: 2 }), "Empty cells in Column 3");
    assert.equal(emptyResult(6, { kind: "box", index: 1 }), "Empty cells in Box 2");
    assert.equal(emptyResult(1, { kind: "cell", index: 4 }), "Cell 5 is empty.");
  });

  it("overwrites wrong entries when the clues have one solution", () => {
    const givens = clues();
    const solved = solutions(givens, 1)[0];
    const entries = gridFromDigits([]);
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = solved[r][c];
    entries[0][2] = 9;
    const scope: Array<[number, number]> = [];
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) scope.push([r, c]);
    const result = repairEntries(givens, entries, scope);
    assert.equal(result.blocked, null);
    assert.equal(result.complete, true);
    assert.equal(result.entries[0][2], solved[0][2]);
  });

  it("solves a box after clearing the wrong digits inside it", () => {
    const givens = clues();
    const solved = solutions(givens, 1)[0];
    const entries = gridFromDigits([]);
    entries[2][0] = 5;
    const result = repairEntries(givens, entries, unitCells("box", 0));
    assert.equal(result.complete, true);
    assert.equal(result.entries[2][0], solved[2][0]);
    assert.equal(result.entries[0][2], solved[0][2]);
    assert.equal(result.entries[4][4], null);
  });

  it("removes a duplicate when the clues do not settle the grid", () => {
    const entries = gridFromDigits([]);
    entries[0][0] = 5;
    entries[0][1] = 5;
    const result = repairEntries(gridFromDigits([]), entries, [
      [0, 0],
      [0, 1],
    ]);
    assert.equal(result.blocked, null);
    assert.equal(result.complete, false);
    assert.equal(result.entries[0][0], null);
    assert.equal(result.entries[0][1], null);
  });

  it("does not invent a solution for contradictory clues", () => {
    const givens = gridFromDigits([]);
    givens[0][0] = 5;
    givens[0][1] = 5;
    const result = repairEntries(givens, gridFromDigits([]), [[0, 2]]);
    assert.equal(result.blocked?.reason, "duplicate");
    assert.equal(result.entries[0][2], null);
  });

  it("never marks a clue that an entry repeats, only the entry", () => {
    const givens = clues();
    const solved = solutions(givens, 1)[0];
    const entries = gridFromDigits([]);
    entries[1][1] = 6;

    const partial = checkProgress(givens, entries);
    assert.equal(partial.reason, "duplicate");
    assert.equal(partial.wrong[1][1], true);
    assert.equal(partial.wrong[1][0], false);
    assert.equal(partial.wrong[6][1], false);
    assert.equal(partial.wrong.flat().filter(Boolean).length, 1);

    const unit = checkUnit(givens, entries, "row", 1);
    assert.equal(unit.reason, "duplicate");
    assert.equal(unit.wrong[1][1], true);
    assert.equal(unit.wrong[1][0], false);
    assert.equal(unit.wrong.flat().filter(Boolean).length, 1);

    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = solved[r][c];
    }
    entries[1][1] = 6;
    const solution = checkSolution(givens, entries);
    assert.equal(solution.reason, "duplicate");
    assert.equal(solution.wrong[1][1], true);
    assert.equal(solution.wrong[1][0], false);
    assert.equal(solution.wrong[6][1], false);
    assert.equal(solution.wrong.flat().filter(Boolean).length, 1);
  });

  it("still marks clues that repeat each other", () => {
    const givens = gridFromDigits([]);
    givens[0][0] = 5;
    givens[0][1] = 5;

    const partial = checkProgress(givens, gridFromDigits([]));
    assert.equal(partial.reason, "duplicate");
    assert.equal(partial.wrong[0][0], true);
    assert.equal(partial.wrong[0][1], true);

    const unit = checkUnit(givens, gridFromDigits([]), "row", 0);
    assert.equal(unit.reason, "duplicate");
    assert.equal(unit.wrong[0][0], true);
    assert.equal(unit.wrong[0][1], true);

    const entries = gridFromDigits([]);
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = 1;
    const solution = checkSolution(givens, entries);
    assert.equal(solution.reason, "duplicate");
    assert.equal(solution.wrong[0][0], true);
    assert.equal(solution.wrong[0][1], true);
  });
});

describe("conflict messages", () => {
  const board = (rows: string) =>
    gridFromDigits(rows.replace(/\s+/g, "").split("").map((ch) => (ch === "_" ? null : (Number(ch) as Digit))));

  it("names each repeated digit by its column", () => {
    const grid = board(
      "23684_5_9 41925_8_3 75839_4_2 823564791 561729384 947183652 382975146 174638925 695412738",
    );
    assert.deepEqual(conflictLines(grid), ["Column 7 has two 7s.", "Column 9 has two 2s."]);
    assert.equal(conflictSummary(conflictLines(grid)), "Column 7 has two 7s. Column 9 has two 2s.");
  });

  it("names a box repeat in plain words, and skips one already named for its row", () => {
    const grid = emptyGrid();
    grid[0][6] = 4;
    grid[2][8] = 4;
    grid[4][3] = 5;
    grid[4][5] = 5;
    assert.deepEqual(conflictLines(grid), ["Row 5 has two 5s.", "Box 3 has two 4s."]);
  });

  it("counts more than two and folds a long list into +N more", () => {
    const grid = emptyGrid();
    grid[0][0] = 1;
    grid[0][4] = 1;
    grid[0][8] = 1;
    grid[2][0] = 2;
    grid[2][1] = 2;
    grid[4][0] = 3;
    grid[4][2] = 3;
    grid[8][7] = 6;
    grid[8][8] = 6;
    const lines = conflictLines(grid);
    assert.equal(lines[0], "Row 1 has three 1s.");
    assert.equal(lines.length, 4);
    assert.equal(conflictSummary(lines), "Row 1 has three 1s. Row 3 has two 2s. +2 more.");
  });

  it("only names repeats that touch an included cell", () => {
    const grid = emptyGrid();
    grid[0][0] = 7;
    grid[0][5] = 7;
    grid[3][2] = 8;
    grid[5][2] = 8;
    assert.deepEqual(conflictLines(grid, (r) => r > 0), ["Column 3 has two 8s."]);
  });
});

describe("result messages", () => {
  const marked = (mask: boolean[][]) => {
    const cells: Array<[number, number]> = [];
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (mask[r][c]) cells.push([r, c]);
    return cells;
  };

  const filledFrom = (givens: Grid) => {
    const solved = solutions(givens, 1)[0];
    const entries = emptyGrid();
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = solved[r][c];
    return entries;
  };

  const vague = [
    "Incorrect",
    "Mistakes in highlighted cells",
    "Duplicates in highlighted cells",
    "Wrong numbers in highlighted cells",
    "Highlighted cells are empty",
    "Highlighted cell is empty",
    "Invalid",
    "No solution",
    "Clues have no unique solution",
    "Add clues to check",
  ];

  it("names the one entry that misses the solution, and outlines that cell", () => {
    const givens = clues();
    givens[0][0] = null;
    const entries = emptyGrid();
    entries[0][0] = 2;
    const verdict = checkProgress(givens, entries);
    const shown = presentVerdict("progress", verdict, "row", 0, givens, entries);
    assert.equal(shown.text, "The 2 in row 1, column 1 doesn't fit the solution.");
    assert.deepEqual(marked(shown.mark), [[0, 0]]);
    assert.equal(verdict.wrong[0][0], true);
  });

  it("names two wrong entries, and folds a third into +N more", () => {
    const givens = clues();
    givens[0][0] = null;
    const two = emptyGrid();
    two[0][0] = 2;
    two[3][2] = 5;
    const pair = presentVerdict("progress", checkProgress(givens, two), "row", 0, givens, two);
    assert.equal(pair.text, "The 2 in row 1, column 1 and the 5 in row 4, column 3 don't fit the solution.");
    assert.deepEqual(marked(pair.mark), [[0, 0], [3, 2]]);

    const three = emptyGrid();
    three[0][0] = 2;
    three[0][2] = 1;
    three[3][2] = 5;
    const more = presentVerdict("progress", checkProgress(givens, three), "row", 0, givens, three);
    assert.equal(more.text, "The 2 in row 1, column 1 and the 1 in row 1, column 3 don't fit the solution. +1 more.");
    assert.deepEqual(marked(more.mark), [[0, 0], [0, 2], [3, 2]]);
  });

  it("says where the empty cells are", () => {
    const givens = clues();
    const one = filledFrom(givens);
    one[2][5] = null;
    const single = presentVerdict("full", checkSolution(givens, one), "row", 0, givens, one);
    assert.equal(single.text, "Row 3, column 6 is still empty.");
    assert.deepEqual(marked(single.mark), [[2, 5]]);
    assert.equal(single.errors.find((line) => line.clear === "dismiss")?.text, "R3C6: empty");

    const two = filledFrom(givens);
    two[2][5] = null;
    two[3][2] = null;
    const pair = presentVerdict("full", checkSolution(givens, two), "row", 0, givens, two);
    assert.equal(pair.text, "Row 3, column 6 and row 4, column 3 are still empty.");
    assert.deepEqual(marked(pair.mark), [[2, 5], [3, 2]]);
    assert.equal(pair.errors.filter((line) => line.text === "Empty cells").length, 1);
    assert.deepEqual(pair.errors.find((line) => line.text === "Empty cells")?.cells, [[2, 5], [3, 2]]);
    const emptyIndex = pair.errors.findIndex((line) => line.text === "Empty cells");
    assert.deepEqual(dismissErrorLine(pair.errors, emptyIndex).map((line) => line.text).includes("Empty cells"), false);
    assert.deepEqual(cellsToClear(pair.errors[emptyIndex], givens, two), []);

    const withDup = filledFrom(givens);
    withDup[0][2] = null;
    withDup[0][5] = null;
    withDup[3][1] = null;
    withDup[1][2] = 6;
    const both = presentVerdict("full", checkSolution(givens, withDup), "row", 0, givens, withDup);
    assert.equal(both.errors.filter((line) => line.text === "Empty cells").length, 1);
    assert.equal(both.errors.filter((line) => line.clear === "entry").length, 1);
    assert.equal(both.mark[0][2], true);
    assert.equal(both.mark[0][5], true);
    assert.equal(both.mark[3][1], true);
    const kept = dismissErrorLine(both.errors, both.errors.findIndex((line) => line.text === "Empty cells"));
    assert.equal(kept.some((line) => line.text === "Empty cells"), false);
    assert.equal(kept.some((line) => line.clear === "entry"), true);
    assert.deepEqual(highlightedByErrors(kept, givens, "full").some(([r, c]) => r === 0 && c === 2), false);
    assert.deepEqual(highlightedByErrors(both.errors, givens, "full").some(([r, c]) => r === 0 && c === 2), true);

    const row = filledFrom(givens);
    for (const c of [2, 3, 5, 6, 7]) row[0][c] = null;
    const sameRow = presentVerdict("full", checkSolution(givens, row), "row", 0, givens, row);
    assert.equal(sameRow.text, "Row 1 has 5 empty cells.");
    assert.equal(marked(sameRow.mark).length, 5);

    const scattered = filledFrom(givens);
    for (const [r, c] of [[0, 2], [1, 6], [2, 4], [3, 1], [4, 4]] as const) scattered[r][c] = null;
    const many = presentVerdict("full", checkSolution(givens, scattered), "row", 0, givens, scattered);
    assert.equal(many.text, "5 cells are still empty.");
    assert.deepEqual(marked(many.mark), [[0, 2], [1, 6], [2, 4], [3, 1], [4, 4]]);
  });

  it("names a duplicate and a miss together, and still leaves the repeated clue unmarked", () => {
    const givens = clues();
    const entries = emptyGrid();
    entries[1][2] = 6;
    entries[0][2] = 1;
    const verdict = checkProgress(givens, entries);
    const shown = presentVerdict("progress", verdict, "row", 0, givens, entries);
    assert.equal(shown.text, "The 1 in row 1, column 3 and the 6 in row 2, column 3 don't fit the solution.");
    assert.deepEqual(marked(shown.mark), [[0, 2], [1, 2]]);
    assert.equal(shown.mark[1][0], false);
    assert.equal(verdict.wrong[1][0], false);
  });

  it("names an empty cell and a wrong digit in one unit", () => {
    const givens = clues();
    const solved = solutions(givens, 1)[0];
    const entries = emptyGrid();
    for (let c = 0; c < 9; c++) if (givens[0][c] == null) entries[0][c] = solved[0][c];
    entries[0][2] = null;
    entries[0][5] = 4;
    const verdict = checkUnit(givens, entries, "row", 0);
    const shown = presentVerdict("unit", verdict, "row", 0, givens, entries);
    assert.equal(shown.text, "The 4 in row 1, column 6 doesn't fit the solution. Row 1, column 3 is still empty.");
    assert.equal(verdict.wrong[0][2], true);
    assert.equal(verdict.wrong[0][5], true);
    assert.equal(shown.mark[0][5], true);
  });

  it("says when clues allow more than one solution or none", () => {
    const open = clues();
    open[2][2] = null;
    const entered = emptyGrid();
    entered[2][2] = 4;
    const many = checkProgress(open, entered);
    const manyShown = presentVerdict("progress", many, "row", 0, open, entered);
    assert.equal(manyShown.text, "These clues allow more than one solution, so entries can't be checked yet.");
    assert.deepEqual(marked(manyShown.mark), []);

    const broken = emptyGrid();
    for (let c = 0; c < 8; c++) broken[0][c] = (c + 1) as Digit;
    broken[1][8] = 9;
    const none = presentVerdict("progress", checkProgress(broken, emptyGrid()), "row", 0, broken, emptyGrid());
    assert.equal(none.text, "These clues have no solution.");

    const elsewhere = emptyGrid();
    elsewhere[0][0] = 5;
    elsewhere[0][1] = 5;
    const otherRow = presentVerdict("unit", checkUnit(elsewhere, emptyGrid(), "row", 4), "row", 4, elsewhere, emptyGrid());
    assert.equal(otherRow.text, "These clues have no solution.");

    const grid = {
      kind: "incorrect" as const,
      reason: "nosolution" as const,
      note: "No solution",
      wrong: blankMask(),
      open: blankMask(),
    };
    assert.equal(presentVerdict("full", grid, "row", 0, clues(), emptyGrid()).text, "This grid has no solution.");
  });

  it("says a unit is not settled yet, and that entries need clues", () => {
    const rowEntries = emptyGrid();
    for (let c = 0; c < 9; c++) rowEntries[0][c] = (c + 1) as Digit;
    const row = presentVerdict("unit", checkUnit(emptyGrid(), rowEntries, "row", 0), "row", 0, emptyGrid(), rowEntries);
    assert.equal(row.text, "Row 1: several solutions");

    const column = emptyGrid();
    for (let r = 0; r < 9; r++) column[r][6] = ((r + 1) as Digit);
    const col = presentVerdict("unit", checkUnit(emptyGrid(), column, "col", 6), "col", 6, emptyGrid(), column);
    assert.equal(col.text, "Column 7: several solutions");

    const cellEntries = emptyGrid();
    cellEntries[0][0] = 5;
    const cell = presentVerdict("unit", checkUnit(emptyGrid(), cellEntries, "cell", 0), "cell", 0, emptyGrid(), cellEntries);
    assert.equal(cell.text, "R1C1: several solutions");

    const boxEntries = emptyGrid();
    const boxDigits = [1, 2, 3, 4, 5, 6, 7, 8, 9] as Digit[];
    unitCells("box", 4).forEach(([r, c], i) => {
      boxEntries[r][c] = boxDigits[i];
    });
    const box = presentVerdict("unit", checkUnit(emptyGrid(), boxEntries, "box", 4), "box", 4, emptyGrid(), boxEntries);
    assert.equal(box.text, "Box 5: several solutions");

    const bare = emptyGrid();
    bare[0][0] = 4;
    const noClues = presentVerdict("progress", checkProgress(emptyGrid(), bare), "row", 0, emptyGrid(), bare);
    assert.equal(noClues.text, "These clues allow more than one solution, so entries can't be checked yet.");
  });

  it("keeps the duplicate sentence and the success lines", () => {
    const givens = clues();
    const repeat = emptyGrid();
    repeat[1][1] = 6;
    const dup = presentVerdict("progress", checkProgress(givens, repeat), "row", 0, givens, repeat);
    assert.equal(dup.text, "The 6 in row 2, column 2 doesn't fit the solution.");
    assert.deepEqual(marked(dup.mark), [[1, 1]]);

    const clash = emptyGrid();
    clash[0][0] = 5;
    clash[0][1] = 5;
    const cluesOnly = presentVerdict("progress", checkProgress(clash, emptyGrid()), "row", 0, clash, emptyGrid());
    assert.equal(cluesOnly.text, "Row 1 has two 5s.");
    assert.deepEqual(marked(cluesOnly.mark), [[0, 0], [0, 1]]);

    const partial = emptyGrid();
    partial[0][2] = solutions(givens, 1)[0][0][2];
    assert.equal(presentVerdict("progress", checkProgress(givens, partial), "row", 0, givens, partial).text, "No mistakes");
    const done = filledFrom(givens);
    assert.equal(presentVerdict("full", checkSolution(givens, done), "row", 0, givens, done).text, "Correct Sudoku");
    assert.equal(presentVerdict("progress", checkProgress(givens, done), "row", 0, givens, done).text, "Correct Sudoku");
    assert.equal(visibleBanner("progress", "No mistakes"), "No mistakes");
    assert.equal(visibleBanner("progress", "Correct Sudoku"), "Correct Sudoku");
    assert.equal(visibleBanner("progress", "Row 1 has two 5s."), null);
    assert.equal(visibleBanner("full", "These clues have no solution."), null);
    assert.equal(visibleBanner("unit", "Row 1 has two 5s."), null);
    assert.equal(visibleBanner("unit", "Correct"), "Correct");
  });

  it("does not fall back to a vague banner", () => {
    const givens = clues();
    givens[0][0] = null;
    const entries = emptyGrid();
    entries[0][0] = 2;
    const texts = [
      presentVerdict("progress", checkProgress(givens, entries), "row", 0, givens, entries).text,
      presentVerdict("full", checkSolution(clues(), filledFrom(clues())), "row", 0, clues(), filledFrom(clues())).text,
      presentVerdict("progress", checkProgress(emptyGrid(), emptyGrid()), "row", 0, emptyGrid(), emptyGrid()).text,
    ];
    for (const text of texts) {
      assert.equal(vague.includes(text), false);
      assert.equal(/highlighted cells/.test(text), false);
    }
  });
});

describe("partial error list", () => {
  it("formats each error as one short line", () => {
    assert.equal(formatPartialError({ kind: "miss", r: 0, c: 0, digit: 2 }), "R1C1: Doesn’t match the solution");
    assert.equal(formatPartialError({ kind: "empty", r: 2, c: 5 }), "R3C6: empty");
    assert.equal(formatPartialError({ kind: "repeat", house: "row", index: 3, digit: 8, count: 2 }), "Row 4: two 8s");
    assert.equal(formatPartialError({ kind: "repeat", house: "col", index: 6, digit: 7, count: 2 }), "Column 7: two 7s");
    assert.equal(formatPartialError({ kind: "repeat", house: "box", index: 2, digit: 4, count: 2 }), "Box 3: two 4s");
    assert.equal(formatPartialError({ kind: "repeat", house: "box", index: 8, digit: 8, count: 3 }), "Box 9: three 8s");
  });

  it("lists every Partial problem and stays off Solution and Unit", () => {
    const givens = clues();
    givens[0][0] = null;
    const one = emptyGrid();
    one[0][0] = 2;
    const miss = checkProgress(givens, one);
    assert.deepEqual(partialErrorLines("full", miss, givens, one).map((line) => line.text), ["R1C1: Doesn’t match the solution"]);
    assert.deepEqual(partialErrorLines("unit", miss, givens, one, "row", 0).map((line) => line.text), ["R1C1: Doesn’t match the solution"]);
    assert.deepEqual(
      partialErrorLines("progress", miss, givens, one).map((line) => line.text),
      ["R1C1: Doesn’t match the solution"],
    );
    assert.deepEqual(partialErrorLines("progress", miss, givens, one)[0].cells, [[0, 0]]);

    const several = emptyGrid();
    several[0][0] = 2;
    several[0][2] = 1;
    several[3][2] = 5;
    const many = partialErrorLines("progress", checkProgress(givens, several), givens, several);
    assert.deepEqual(many?.map((line) => line.text), [
      "R1C1: Doesn’t match the solution",
      "R1C3: Doesn’t match the solution",
      "R4C3: Doesn’t match the solution",
    ]);

    const column = emptyGrid();
    column[8][0] = 1;
    const columnEntries = emptyGrid();
    columnEntries[0][6] = 7;
    columnEntries[4][6] = 7;
    assert.deepEqual(
      partialErrorLines("progress", checkProgress(column, columnEntries), column, columnEntries)?.map((line) => line.text),
      ["Column 7: two 7s"],
    );

    const box = emptyGrid();
    box[8][0] = 1;
    const boxEntries = emptyGrid();
    boxEntries[0][6] = 4;
    boxEntries[2][8] = 4;
    const boxLines = partialErrorLines("progress", checkProgress(box, boxEntries), box, boxEntries);
    assert.deepEqual(boxLines?.map((line) => line.text), ["Box 3: two 4s"]);
    assert.deepEqual(boxLines?.[0].cells, [
      [0, 6],
      [2, 8],
    ]);

    const open = clues();
    open[2][2] = null;
    const entered = emptyGrid();
    entered[2][2] = 4;
    assert.deepEqual(partialErrorLines("progress", checkProgress(open, entered), open, entered)?.map((line) => line.text), [
      "Clues have more than one solution",
    ]);
    assert.deepEqual(partialErrorLines("progress", checkProgress(givens, emptyGrid()), givens, emptyGrid()), []);

    const flagged = blankMask();
    flagged[2][5] = true;
    const emptyVerdict = {
      kind: "incorrect" as const,
      reason: "mismatch" as const,
      wrong: flagged,
      open: blankMask(),
    };
    assert.deepEqual(partialErrorLines("progress", emptyVerdict, clues(), emptyGrid())?.map((line) => line.text), ["R3C6: empty"]);

    const all = [
      ...(many ?? []),
      ...(boxLines ?? []),
      { text: formatPartialError({ kind: "repeat", house: "box", index: 7, digit: 8, count: 3 }), cells: [] },
    ];
    for (const line of all) assert.ok(line.text.length <= 32, line.text);
  });

  it("shows the list only after a Partial check that found errors", () => {
    assert.equal(partialErrorListVisible("progress", false, 3), false);
    assert.equal(partialErrorListVisible("progress", true, 0), false);
    assert.equal(partialErrorListVisible("full", true, 4), true);
    assert.equal(partialErrorListVisible("unit", true, 4), true);
    assert.equal(partialErrorListVisible("progress", true, 2), true);

    const givens = clues();
    const clean = partialErrorLines("progress", checkProgress(givens, emptyGrid()), givens, emptyGrid());
    assert.equal(partialErrorListVisible("progress", true, clean?.length ?? 0), false);
    const wrong = clues();
    wrong[0][0] = null;
    const entries = emptyGrid();
    entries[0][0] = 2;
    const lines = partialErrorLines("progress", checkProgress(wrong, entries), wrong, entries);
    assert.equal(partialErrorListVisible("progress", true, lines?.length ?? 0), true);
    assert.equal(partialErrorListVisible("full", true, lines.length), true);
  });

  it("clears the bad entry, never a clue, and only the duplicates that miss the solution", () => {
    const givens = clues();
    const entries = emptyGrid();
    entries[0][2] = 5;
    const repeat = partialErrorLines("progress", checkProgress(givens, entries), givens, entries)?.find((line) => line.clear === "entry");
    assert.ok(repeat);
    assert.equal(givens[0][0], 5);
    assert.equal(repeat.text, "R1C3: Doesn’t match the solution");
    assert.deepEqual(cellsToClear(repeat, givens, entries), [[0, 2]]);
    assert.equal(clearLabel([[0, 2]]), "Clear R1C3");
    assert.deepEqual(highlightedByErrors([repeat], givens, "progress").some(([r, c]) => givens[r][c] != null), false);

    const kept = emptyGrid();
    kept[0][2] = 4;
    kept[0][5] = 4;
    const pairLines = partialErrorLines("progress", checkProgress(givens, kept), givens, kept);
    assert.deepEqual(pairLines.map((line) => line.text), ["R1C6: Doesn’t match the solution"]);
    assert.deepEqual(cellsToClear(pairLines[0], givens, kept), [[0, 5]]);

    const open = emptyGrid();
    open[8][0] = 1;
    const both = emptyGrid();
    both[0][6] = 7;
    both[4][6] = 7;
    const column = partialErrorLines("progress", checkProgress(open, both), open, both)?.[0];
    assert.equal(column?.clear, "repeat");
    assert.deepEqual(cellsToClear(column!, open, both), [
      [0, 6],
      [4, 6],
    ]);
    assert.equal(clearLabel(cellsToClear(column!, open, both)), "Clear R1C7 and R5C7");

    const miss = partialErrorLines("progress", checkProgress(givens, entries), givens, entries)?.find((line) => line.clear === "entry");
    if (miss) assert.ok(cellsToClear(miss, givens, entries).every(([r, c]) => givens[r][c] == null));
    const fitting = emptyGrid();
    fitting[0][2] = 4;
    assert.deepEqual(cellsToClear({ clear: "repeat", cells: [[0, 0], [0, 2]] }, givens, fitting), []);
    assert.deepEqual(cellsToClear({ clear: "entry", cells: [[0, 0]] }, givens, entries), []);
    assert.deepEqual(cellsToClear({ clear: "none", cells: [[2, 5]] }, givens, emptyGrid()), []);
    assert.deepEqual(cellsToClear({ clear: "dismiss", cells: [[2, 5], [3, 2]] }, givens, emptyGrid()), []);
    assert.deepEqual(
      cellsToClear({ clear: "repeat", cells: [[0, 0], [0, 2]] }, givens, entries).some(([r, c]) => givens[r][c] != null),
      false,
    );
  });
});

describe("one mistake, one line", () => {
  const texts = (mode: "full" | "progress" | "unit", givens: Grid, entries: Grid, kind: "cell" | "row" | "col" | "box" = "row", index = 0) => {
    const verdict = mode === "full" ? checkSolution(givens, entries) : mode === "progress" ? checkProgress(givens, entries) : checkUnit(givens, entries, kind, index);
    return partialErrorLines(mode, verdict, givens, entries, kind, index).map((line) => line.text);
  };

  it("reports the Box 1 repro once, inside the box", () => {
    const givens = emptyGrid();
    givens[0][1] = 2;
    givens[0][2] = 6;
    givens[1][0] = 4;
    givens[1][1] = 9;
    givens[2][0] = 7;
    givens[2][1] = 5;
    givens[2][2] = 8;
    givens[0][5] = 1;
    givens[7][0] = 1;
    const entries = emptyGrid();
    entries[0][0] = 1;
    entries[1][2] = 1;
    assert.deepEqual(texts("unit", givens, entries, "box", 0), ["Box 1: two 1s"]);
    assert.deepEqual(texts("unit", givens, entries, "row", 0), ["Row 1: two 1s"]);
    assert.deepEqual(texts("unit", givens, entries, "col", 0), ["Column 1: two 1s"]);
    assert.deepEqual(texts("unit", givens, entries, "cell", 0), ["Row 1: two 1s"]);
    const lines = partialErrorLines("unit", checkUnit(givens, entries, "box", 0), givens, entries, "box", 0);
    assert.deepEqual(lines[0].cells, [[0, 0], [1, 2]]);
    assert.deepEqual(cellsToClear(lines[0], givens, entries), [[0, 0], [1, 2]]);
  });

  it("names the one cell a unique solution identifies, on every tab and unit", () => {
    const solved = solutions(clues(), 1)[0];
    const givens = clues();
    givens[0][0] = null;
    const entries = emptyGrid();
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = solved[r][c];
    entries[0][0] = 2;
    const miss = ["R1C1: Doesn’t match the solution"];
    assert.deepEqual(texts("progress", givens, entries), miss);
    assert.deepEqual(texts("unit", givens, entries, "cell", 0), miss);
    assert.deepEqual(texts("unit", givens, entries, "row", 0), miss);
    assert.deepEqual(texts("unit", givens, entries, "col", 0), miss);
    assert.deepEqual(texts("unit", givens, entries, "box", 0), miss);
    assert.deepEqual(texts("full", givens, entries), miss);
    assert.deepEqual(highlightedByErrors(partialErrorLines("full", checkSolution(givens, entries), givens, entries), givens, "full"), [[0, 0]]);
  });

  it("collapses a row-and-column duplicate of one entry into that entry", () => {
    const givens = clues();
    const entries = emptyGrid();
    entries[1][1] = 6;
    const miss = ["R2C2: Doesn’t match the solution"];
    assert.deepEqual(texts("progress", givens, entries), miss);
    assert.deepEqual(texts("unit", givens, entries, "row", 1), miss);
    assert.deepEqual(texts("unit", givens, entries, "col", 1), miss);
    assert.deepEqual(texts("unit", givens, entries, "box", 0), miss);
    const solved = solutions(givens, 1)[0];
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = solved[r][c];
    entries[1][1] = 6;
    assert.deepEqual(texts("full", givens, entries), miss);
    assert.deepEqual(highlightedByErrors(partialErrorLines("progress", checkProgress(givens, entries), givens, entries), givens, "progress").some(([r, c]) => givens[r][c] != null), false);
  });

  it("lists a row repeat that is also a box once, and three of a digit once", () => {
    const givens = emptyGrid();
    givens[8][8] = 2;
    const pair = emptyGrid();
    pair[0][0] = 4;
    pair[0][1] = 4;
    assert.deepEqual(texts("progress", givens, pair), ["Row 1: two 4s"]);
    assert.deepEqual(texts("unit", givens, pair, "box", 0), ["Box 1: two 4s"]);
    assert.deepEqual(texts("unit", givens, pair, "row", 0), ["Row 1: two 4s"]);

    const triple = emptyGrid();
    triple[0][0] = 1;
    triple[0][3] = 1;
    triple[0][6] = 1;
    assert.deepEqual(texts("progress", givens, triple), ["Row 1: three 1s"]);
    const solutionLines = texts("full", givens, triple).filter((line) => line !== "Empty cells");
    assert.deepEqual(solutionLines, ["Row 1: three 1s"]);
  });

  it("keeps an empty cell and a duplicate as two mistakes, and drops a dismissed highlight", () => {
    const givens = clues();
    const solved = solutions(givens, 1)[0];
    const entries = emptyGrid();
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = solved[r][c];
    entries[2][5] = null;
    const single = partialErrorLines("full", checkSolution(givens, entries), givens, entries);
    assert.deepEqual(single.map((line) => line.text), ["R3C6: empty"]);
    assert.deepEqual(highlightedByErrors(dismissErrorLine(single, 0), givens, "full"), []);

    entries[1][2] = 6;
    entries[0][2] = null;
    entries[3][1] = null;
    const both = partialErrorLines("full", checkSolution(givens, entries), givens, entries);
    assert.deepEqual(both.map((line) => line.text), ["R2C3: Doesn’t match the solution", "Empty cells"]);
    const kept = dismissErrorLine(both, both.findIndex((line) => line.text === "Empty cells"));
    assert.deepEqual(highlightedByErrors(kept, givens, "full"), [[1, 2]]);
    assert.equal(highlightedByErrors(both, givens, "full").some(([r, c]) => r === 0 && c === 2), true);
  });

  it("leaves several solutions and no solution as a single line", () => {
    const open = clues();
    open[2][2] = null;
    const entered = emptyGrid();
    entered[2][2] = 4;
    assert.deepEqual(texts("progress", open, entered), ["Clues have more than one solution"]);
    assert.deepEqual(texts("unit", open, entered, "cell", 2 * 9 + 2), ["R3C3: Doesn’t match the solution"]);
    const unfinished = texts("full", open, entered);
    assert.equal(unfinished.filter((line) => line === "R3C3: Doesn’t match the solution").length, 0);
    assert.equal(new Set(unfinished).size, unfinished.length);

    const broken = emptyGrid();
    for (let c = 0; c < 8; c++) broken[0][c] = (c + 1) as Digit;
    broken[1][8] = 9;
    assert.deepEqual(texts("progress", broken, emptyGrid()), ["Provided clues have no solution"]);
    const full = partialErrorLines("full", { kind: "incorrect", reason: "nosolution", note: "No solution", wrong: blankMask(), open: blankMask() }, clues(), emptyGrid());
    assert.deepEqual(full.map((line) => line.text), ["Grid has no solution"]);
  });
});

describe("check regressions", () => {
  const puzzle = () => gridFromDigits(parseDigits(EXAMPLE_CLUES));
  const filled = (givens: Grid, edits: Array<[number, number, Digit]> = []) => {
    const solved = solutions(givens, 1)[0];
    const entries = emptyGrid();
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (givens[r][c] == null) entries[r][c] = solved[r][c];
    for (const [r, c, digit] of edits) entries[r][c] = digit;
    return entries;
  };
  const shown = (kind: "cell" | "row" | "col" | "box", index: number, entries: Grid, givens = puzzle()) =>
    presentVerdict("unit", checkUnit(givens, entries, kind, index), kind, index, givens, entries);

  it("says Correct for a full-grid unit that does not hold the mistakes", () => {
    const givens = puzzle();
    const entries = filled(givens, [[0, 2, 1], [1, 1, 1]]);
    for (const [kind, index] of [["col", 3], ["col", 8], ["col", 0]] as const) {
      const result = shown(kind, index, entries);
      assert.equal(result.text, "Correct");
      assert.deepEqual(result.errors, []);
    }
  });

  it("never calls a correct unit Correct Sudoku while the grid is wrong", () => {
    const givens = puzzle();
    const entries = filled(givens, [[0, 2, 1]]);
    for (const [kind, index] of [["box", 8], ["col", 8], ["cell", 80]] as const) {
      const result = shown(kind, index, entries);
      assert.equal(result.text, "Correct");
      assert.equal(result.text === "Correct Sudoku", false);
    }
  });

  it("keeps a column result inside that column", () => {
    const givens = puzzle();
    const entries = filled(givens, [[0, 2, 1], [1, 1, 1]]);
    const column = shown("col", 0, entries);
    assert.equal(column.text, "Correct");
    for (const line of column.errors) {
      assert.ok(line.cells.every(([r, c]) => c === 0 || givens[r][c] != null));
      assert.ok(cellsToClear(line, givens, entries).every(([, c]) => c === 0));
    }
    const holding = shown("col", 2, entries);
    assert.deepEqual(holding.errors.map((line) => line.text), ["R1C3: Doesn’t match the solution"]);
    assert.deepEqual(cellsToClear(holding.errors[0], givens, entries), [[0, 2]]);
  });

  it("names a repeat Row 1: two 1s when the clues have many solutions", () => {
    const givens = emptyGrid();
    givens[0][0] = 1;
    const entries = emptyGrid();
    entries[0][4] = 1;
    const lines = partialErrorLines("progress", checkProgress(givens, entries), givens, entries);
    assert.deepEqual(lines.map((line) => line.text), ["Row 1: two 1s"]);
    assert.deepEqual(cellsToClear(lines[0], givens, entries), [[0, 4]]);
  });

  it("uses the short list lines for history", () => {
    const givens = puzzle();
    const entries = filled(givens, [[0, 2, 1]]);
    const result = presentVerdict("full", checkSolution(givens, entries), "row", 0, givens, entries);
    assert.equal(checkHistoryTitle(result.text, result.errors), result.errors[0].text);
    assert.equal(checkHistoryTitle("Correct", []), "Correct");
    assert.equal(checkHistoryTitle("long", [{ text: "A" }, { text: "B" }, { text: "C" }]), "A. B. +1 more");
  });
});

describe("partial check with no clues", () => {
  const asEntries = (grid: Grid) => {
    const entries = emptyGrid();
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) entries[r][c] = grid[r][c];
    return entries;
  };

  it("accepts a full valid grid that has no clues", () => {
    const entries = asEntries(solutions(clues(), 1)[0]);
    const verdict = checkProgress(emptyGrid(), entries);
    assert.equal(verdict.kind, "correct");
    assert.equal(verdict.reason, null);
    const shown = presentVerdict("progress", verdict, "row", 0, emptyGrid(), entries);
    assert.equal(shown.text, "Correct Sudoku");
    assert.deepEqual(shown.errors, []);
    assert.equal(visibleBanner("progress", shown.text), "Correct Sudoku");
  });

  it("names the duplicate in a full grid that has no clues", () => {
    const entries = asEntries(solutions(clues(), 1)[0]);
    entries[0][0] = entries[0][1];
    const verdict = checkProgress(emptyGrid(), entries);
    assert.equal(verdict.kind, "incorrect");
    assert.equal(verdict.reason, "duplicate");
    assert.equal(verdict.wrong[0][0], true);
    assert.equal(verdict.wrong[0][1], true);
    const lines = partialErrorLines("progress", verdict, emptyGrid(), entries);
    assert.equal(lines.length, 1);
    assert.equal(lines[0].clear, "repeat");
    assert.ok(lines[0].text.startsWith("Row 1:"));
  });

  it("does not block a partly filled grid that has no clues", () => {
    const entries = emptyGrid();
    entries[0][0] = 4;
    entries[1][1] = 2;
    const verdict = checkProgress(emptyGrid(), entries);
    assert.notEqual(verdict.note, "Add clues to check");
    assert.equal(verdict.wrong.some((row) => row.some(Boolean)), false);
    const shown = presentVerdict("progress", verdict, "row", 0, emptyGrid(), entries);
    assert.equal(shown.text, "These clues allow more than one solution, so entries can't be checked yet.");
    assert.deepEqual(partialErrorLines("progress", verdict, emptyGrid(), entries).map((line) => line.text), ["Clues have more than one solution"]);
  });
});
