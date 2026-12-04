// The loom board: a 5x5 grid of letter tiles, a seeded random source so the same
// ?seed=N always weaves the same cloth, gravity that drops letters after a weave,
// and planting: the loom always hides at least one word that fits the current
// pattern card, so a careful player is never stuck.
import { COLS, ROWS, LETTER_BAG } from './config.js';

/** A tiny deterministic generator (mulberry32): same seed, same letters. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fresh empty board (rows of tiles, each { letter }). */
export function createBoard() {
  const grid = [];
  for (let row = 0; row < ROWS; row += 1) {
    grid.push(new Array(COLS).fill(null).map(() => ({ letter: '' })));
  }
  return { grid };
}

/** One random filler letter from the weighted bag. */
export function randomLetter(rng) {
  return LETTER_BAG[Math.floor(rng() * LETTER_BAG.length)];
}

/** A random walk of `length` steps over the grid, each step to a fresh neighbour. */
function randomWalk(rng, length) {
  const cells = [];
  let row = Math.floor(rng() * ROWS);
  let col = Math.floor(rng() * COLS);
  cells.push([row, col]);
  const used = new Set([`${row},${col}`]);
  while (cells.length < length) {
    const neighbours = [];
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nextRow = row + dr;
        const nextCol = col + dc;
        if (nextRow < 0 || nextRow >= ROWS || nextCol < 0 || nextCol >= COLS) continue;
        if (used.has(`${nextRow},${nextCol}`)) continue;
        neighbours.push([nextRow, nextCol]);
      }
    }
    if (neighbours.length === 0) return null;
    const pick = neighbours[Math.floor(rng() * neighbours.length)];
    [row, col] = pick;
    used.add(`${row},${col}`);
    cells.push([row, col]);
  }
  return cells;
}

/** Hide `word` on the board along a random walk, overwriting the filler letters. */
export function plantWord(board, word, rng) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const path = randomWalk(rng, word.length);
    if (path === null) continue;
    path.forEach(([row, col], index) => {
      board.grid[row][col].letter = word[index];
    });
    return path;
  }
  return null;
}

/** Fill every empty tile with a random letter. */
export function fillBoard(board, rng) {
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (board.grid[row][col].letter === '') board.grid[row][col].letter = randomLetter(rng);
    }
  }
}

/** Build a fresh board for a tapestry: filler everywhere, then one pattern word hidden in it. */
export function freshBoard(rng, patternWords) {
  const board = createBoard();
  fillBoard(board, rng);
  if (patternWords.length > 0) {
    const word = patternWords[Math.floor(rng() * patternWords.length)];
    plantWord(board, word, rng);
  }
  return board;
}

/** Are two cells neighbours (including diagonals), and not the same cell? */
export function areNeighbours(a, b) {
  const dr = Math.abs(a[0] - b[0]);
  const dc = Math.abs(a[1] - b[1]);
  return dr <= 1 && dc <= 1 && (dr !== 0 || dc !== 0);
}

/** The word spelled by a path of cells, or '' when the path is empty. */
export function wordOfPath(board, path) {
  return path.map(([row, col]) => board.grid[row][col].letter).join('');
}

/** Depth-first search for a path spelling `word` on the board, or null. */
export function findWordPath(board, word) {
  const path = [];
  const used = new Set();
  function walk(row, col, index) {
    if (board.grid[row][col].letter !== word[index]) return false;
    if (used.has(`${row},${col}`)) return false;
    used.add(`${row},${col}`);
    path.push([row, col]);
    if (index === word.length - 1) return true;
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nextRow = row + dr;
        const nextCol = col + dc;
        if (nextRow < 0 || nextRow >= ROWS || nextCol < 0 || nextCol >= COLS) continue;
        if (walk(nextRow, nextCol, index + 1)) return true;
      }
    }
    used.delete(`${row},${col}`);
    path.pop();
    return false;
  }
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (walk(row, col, 0)) return path;
    }
  }
  return null;
}

/** The first word from `candidates` that the board currently holds, with its path. */
export function findAnyWord(board, candidates) {
  for (const word of candidates) {
    const path = findWordPath(board, word);
    if (path !== null) return { word, path };
  }
  return null;
}

/** Remove the path's tiles, let the letters above fall, and refill from the top. */
export function weaveOut(board, path, rng) {
  for (const [row, col] of path) board.grid[row][col].letter = '';
  for (let col = 0; col < COLS; col += 1) {
    let write = ROWS - 1;
    for (let row = ROWS - 1; row >= 0; row -= 1) {
      if (board.grid[row][col].letter !== '') {
        board.grid[write][col].letter = board.grid[row][col].letter;
        write -= 1;
      }
    }
    while (write >= 0) {
      board.grid[write][col].letter = randomLetter(rng);
      write -= 1;
    }
  }
}

/** Make sure the board still hides a pattern word; plant one when it does not. */
export function ensurePatternWord(board, patternWords, rng) {
  if (findAnyWord(board, patternWords) !== null) return;
  if (patternWords.length === 0) return;
  const word = patternWords[Math.floor(rng() * patternWords.length)];
  plantWord(board, word, rng);
}
