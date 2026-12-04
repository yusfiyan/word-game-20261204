// The loom board: a 5x5 grid of letter tiles, a seeded random source so the
// same ?seed=N always weaves the same cloth, gravity that drops letters
// after a weave, and planting — the loom always hides a word the thread can
// reach, so a careful player is never stuck. It also holds the board solver:
// a walk over every path the board holds, pruned by the word list's prefixes,
// so the autopilot (and the chain check) can ask what the board really holds.
import { COLS, ROWS, LETTER_BAG, MAX_WORD, countBends } from './config.js';
import { buildPrefixSet, WORD_SET, wordsStartingWith } from './words.js';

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

/** The eight neighbours of a cell (including diagonals), inside the board. */
export function neighboursOf(row, col) {
  const out = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const nextRow = row + dr;
      const nextCol = col + dc;
      if (nextRow < 0 || nextRow >= ROWS || nextCol < 0 || nextCol >= COLS) continue;
      out.push([nextRow, nextCol]);
    }
  }
  return out;
}

/**
 * A random walk of `length` steps over fresh cells. When `minBends` is set,
 * the walk must turn at least that many times (a river-bend path).
 */
export function randomWalk(rng, length, minBends = 0) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const cells = [];
    let row = Math.floor(rng() * ROWS);
    let col = Math.floor(rng() * COLS);
    cells.push([row, col]);
    const used = new Set([`${row},${col}`]);
    let stuck = false;
    while (cells.length < length) {
      const open = neighboursOf(row, col).filter(([r, c]) => !used.has(`${r},${c}`));
      if (open.length === 0) {
        stuck = true;
        break;
      }
      const pick = open[Math.floor(rng() * open.length)];
      [row, col] = pick;
      used.add(`${row},${col}`);
      cells.push([row, col]);
    }
    if (stuck) continue;
    if (countBends(cells) < minBends) continue;
    return cells;
  }
  return null;
}

/** Hide `word` on the board along a random walk, overwriting filler letters. */
export function plantWord(board, word, rng, minBends = 0) {
  const path = randomWalk(rng, word.length, minBends);
  if (path === null) return null;
  path.forEach(([row, col], index) => {
    board.grid[row][col].letter = word[index];
  });
  return path;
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
export function freshBoard(rng, patternWords, minBends = 0) {
  const board = createBoard();
  fillBoard(board, rng);
  if (patternWords.length > 0) {
    const word = patternWords[Math.floor(rng() * patternWords.length)];
    plantWord(board, word, rng, minBends);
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
    for (const [nextRow, nextCol] of neighboursOf(row, col)) {
      if (walk(nextRow, nextCol, index + 1)) return true;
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

/**
 * Walk every path the board holds (up to MAX_WORD tiles) and return the best
 * word the board can spell. `test(word, path)` is the rule a word must pass
 * (pattern card and, for the thread, its first letter); `score(word, path)`
 * ranks the ones that pass — longer and richer words win. Prefix pruning
 * keeps the walk fast: a path that cannot start any word is cut at once.
 */
export function solveBoard(board, test, score) {
  const prefixes = buildPrefixSet();
  let best = null;
  let bestScore = -Infinity;
  const used = new Set();
  const path = [];
  let letters = '';
  function visit(row, col) {
    const key = `${row},${col}`;
    if (used.has(key)) return;
    const nextLetters = letters + board.grid[row][col].letter;
    if (nextLetters.length > 1 && !prefixes.has(nextLetters) && !WORD_SET.has(nextLetters)) {
      // This string starts no word and is no word: the path is a dead end.
      return;
    }
    used.add(key);
    path.push([row, col]);
    const before = letters;
    letters = nextLetters;
    if (letters.length >= 3) {
      const pathCopy = path.map(([r, c]) => [r, c]);
      if (test(letters, pathCopy)) {
        const value = score(letters, pathCopy);
        if (value > bestScore) {
          bestScore = value;
          best = { word: letters, path: pathCopy };
        }
      }
    }
    if (letters.length < MAX_WORD) {
      for (const [nextRow, nextCol] of neighboursOf(row, col)) visit(nextRow, nextCol);
    }
    letters = before;
    path.pop();
    used.delete(key);
  }
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) visit(row, col);
  }
  return best;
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

/**
 * Make sure the board still hides a word the thread can reach: a pattern
 * word that starts with `threadLetter`. When none is on the board, plant
 * one (a bending path when the pattern card demands bends). When no pattern
 * word starts with the letter at all, plant any word that does — the weaver
 * can always move the thread forward.
 */
export function ensureChainWord(board, patternWords, threadLetter, rng, minBends = 0) {
  if (threadLetter === null) return;
  const chain = patternWords.filter((word) => word[0] === threadLetter);
  if (findAnyWord(board, chain) !== null) return;
  if (chain.length > 0) {
    const word = chain[Math.floor(rng() * chain.length)];
    plantWord(board, word, rng, minBends);
    return;
  }
  const any = wordsStartingWith(threadLetter);
  if (any.length > 0) {
    plantWord(board, any[Math.floor(rng() * any.length)], rng, 0);
  }
}
