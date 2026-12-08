import assert from "node:assert/strict";
import test from "node:test";
import {
  LEVELS,
  countSolutions,
  generate,
  hasConflict,
  hashString,
  isCompleteAndValid,
  mulberry32,
  sharesHouse,
} from "../engine.js";

test("houses and conflicts", () => {
  assert.equal(sharesHouse(0, 0), false);
  assert.equal(sharesHouse(0, 1), true);
  assert.equal(sharesHouse(0, 9), true);
  assert.equal(sharesHouse(0, 10), true);
  assert.equal(sharesHouse(0, 80), false);

  const values = new Uint8Array(81);
  values[0] = 5;
  values[1] = 5;
  assert.equal(hasConflict(values, 0), true);
  assert.equal(hasConflict(values, 2), false);
});

test("puzzles are valid, unique, and stable for a daily seed", () => {
  const started = Date.now();
  for (const level of Object.keys(LEVELS)) {
    for (let seed = 1; seed <= 3; seed += 1) {
      const { puzzle, solution, clues } = generate(level, mulberry32(seed * 997));
      assert.equal(isCompleteAndValid(solution), true, `${level} solution`);
      assert.equal(countSolutions(puzzle, 2), 1, `${level} uniqueness`);
      assert.ok(clues <= LEVELS[level] + 1, `${level} has ${clues} clues, target ${LEVELS[level]}`);
      assert.ok(clues >= 22, `${level} has ${clues} clues`);
      for (let i = 0; i < 81; i += 1) {
        if (puzzle[i]) assert.equal(puzzle[i], solution[i]);
        else assert.equal(hasConflict(puzzle, i), false);
      }
    }
  }

  const key = hashString("2026-12-08:orta");
  const first = generate("orta", mulberry32(key));
  const second = generate("orta", mulberry32(key));
  assert.deepEqual(Array.from(first.puzzle), Array.from(second.puzzle));
  assert.deepEqual(Array.from(first.solution), Array.from(second.solution));

  const other = generate("orta", mulberry32(hashString("2026-12-09:orta")));
  assert.notDeepEqual(Array.from(first.puzzle), Array.from(other.puzzle));
  console.log(`generated 12 puzzles in ${Date.now() - started}ms`);
});
