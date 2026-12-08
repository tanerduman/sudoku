const LEVELS = {
  kolay: 42,
  orta: 34,
  zor: 28,
  usta: 24,
};

const BASE_ROWS = [
  "534678912",
  "672195348",
  "198342567",
  "859761423",
  "426853791",
  "713924856",
  "961537284",
  "287419635",
  "345286179",
];

function shuffle(items, rng) {
  const list = items.slice();
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = list[i];
    list[i] = list[j];
    list[j] = swap;
  }
  return list;
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function rng() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function sharesHouse(a, b) {
  if (a === b) return false;
  const ar = (a / 9) | 0;
  const ac = a % 9;
  const br = (b / 9) | 0;
  const bc = b % 9;
  if (ar === br || ac === bc) return true;
  return ((ar / 3) | 0) === ((br / 3) | 0) && ((ac / 3) | 0) === ((bc / 3) | 0);
}

export function hasConflict(values, index) {
  const value = values[index];
  if (!value) return false;
  for (let i = 0; i < 81; i += 1) {
    if (values[i] === value && sharesHouse(index, i)) return true;
  }
  return false;
}

export function countSolutions(source, limit = 2) {
  const rows = new Uint16Array(9);
  const cols = new Uint16Array(9);
  const boxes = new Uint16Array(9);
  const empty = [];

  for (let i = 0; i < 81; i += 1) {
    const n = source[i];
    if (!n) {
      empty.push(i);
      continue;
    }
    const bit = 1 << n;
    const r = (i / 9) | 0;
    const c = i % 9;
    const b = ((r / 3) | 0) * 3 + ((c / 3) | 0);
    rows[r] |= bit;
    cols[c] |= bit;
    boxes[b] |= bit;
  }

  let found = 0;
  const total = empty.length;

  function search(k) {
    if (found >= limit) return;
    if (k === total) {
      found += 1;
      return;
    }

    let bestAt = k;
    let bestMask = 0;
    let bestCount = 10;
    for (let e = k; e < total; e += 1) {
      const i = empty[e];
      const r = (i / 9) | 0;
      const c = i % 9;
      const b = ((r / 3) | 0) * 3 + ((c / 3) | 0);
      const mask = 0x3fe & ~rows[r] & ~cols[c] & ~boxes[b];
      let count = 0;
      let bits = mask;
      while (bits) {
        bits &= bits - 1;
        count += 1;
      }
      if (count < bestCount) {
        bestCount = count;
        bestMask = mask;
        bestAt = e;
        if (count < 2) break;
      }
    }
    if (bestCount === 0) return;

    const i = empty[bestAt];
    empty[bestAt] = empty[k];
    empty[k] = i;
    const r = (i / 9) | 0;
    const c = i % 9;
    const b = ((r / 3) | 0) * 3 + ((c / 3) | 0);

    for (let n = 1; n <= 9; n += 1) {
      const bit = 1 << n;
      if ((bestMask & bit) === 0) continue;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      search(k + 1);
      rows[r] ^= bit;
      cols[c] ^= bit;
      boxes[b] ^= bit;
      if (found >= limit) return;
    }
  }

  search(0);
  return found;
}

function filledGrid(rng) {
  const digit = [0, ...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng)];
  const bands = shuffle([0, 1, 2], rng);
  const stacks = shuffle([0, 1, 2], rng);
  const rowsInBand = [0, 1, 2].map(() => shuffle([0, 1, 2], rng));
  const colsInStack = [0, 1, 2].map(() => shuffle([0, 1, 2], rng));
  const rowMap = [];
  const colMap = [];
  for (let band = 0; band < 3; band += 1) {
    for (let row = 0; row < 3; row += 1) rowMap.push(bands[band] * 3 + rowsInBand[band][row]);
  }
  for (let stack = 0; stack < 3; stack += 1) {
    for (let col = 0; col < 3; col += 1) colMap.push(stacks[stack] * 3 + colsInStack[stack][col]);
  }

  const grid = new Uint8Array(81);
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      grid[r * 9 + c] = digit[Number(BASE_ROWS[rowMap[r]][colMap[c]])];
    }
  }

  if (rng() < 0.5) {
    const transposed = new Uint8Array(81);
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) transposed[c * 9 + r] = grid[r * 9 + c];
    }
    return transposed;
  }
  return grid;
}

export function isCompleteAndValid(grid) {
  if (!grid || grid.length !== 81) return false;
  for (let i = 0; i < 81; i += 1) {
    if (grid[i] < 1 || grid[i] > 9) return false;
    if (hasConflict(grid, i)) return false;
  }
  return true;
}

function clueCount(grid) {
  let count = 0;
  for (let i = 0; i < 81; i += 1) if (grid[i]) count += 1;
  return count;
}

function dig(grid, target, rng) {
  const order = shuffle(
    Array.from({ length: 81 }, (_, index) => index),
    rng,
  );

  for (const i of order) {
    if (clueCount(grid) <= target) return;
    const j = 80 - i;
    if (i > j) continue;
    if (!grid[i] || (i !== j && !grid[j])) continue;
    const a = grid[i];
    const b = grid[j];
    grid[i] = 0;
    if (i !== j) grid[j] = 0;
    if (countSolutions(grid, 2) !== 1) {
      grid[i] = a;
      if (i !== j) grid[j] = b;
    }
  }

  for (const i of order) {
    if (clueCount(grid) <= target) return;
    if (!grid[i]) continue;
    const kept = grid[i];
    grid[i] = 0;
    if (countSolutions(grid, 2) !== 1) grid[i] = kept;
  }
}

export function generate(level, rng) {
  const target = LEVELS[level] ?? LEVELS.orta;
  let best = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const solution = filledGrid(rng);
    const puzzle = solution.slice();
    dig(puzzle, target, rng);
    const clues = clueCount(puzzle);
    const candidate = { puzzle, solution, clues };
    const distance = Math.abs(clues - target);
    if (!best || distance < Math.abs(best.clues - target)) best = candidate;
    if (distance <= 1) return candidate;
  }
  return best;
}

export { LEVELS };
