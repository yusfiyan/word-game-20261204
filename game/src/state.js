// WORDLOOM's state machine: title, how-to, play, tapestry-complete and game-over,
// plus the scoring heart — letter values, length bonus, pattern doubling and the
// combo multiplier — and the 90-second clock on every tapestry.
import {
  COLS, ROWS, MIN_WORD, LETTER_POINTS, TAPESTRIES, TAPESTRY_SECONDS,
  rankTitle,
} from './config.js';
import { WORD_SET, THEME_FIRE, patternPool } from './words.js';
import {
  createRandom, freshBoard, weaveOut, ensurePatternWord, wordOfPath,
  areNeighbours, findAnyWord, findWordPath,
} from './board.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_HOWTO = 'howto';
export const SCREEN_PLAY = 'play';
export const SCREEN_TAPESTRY_DONE = 'tapestry-done';
export const SCREEN_GAME_OVER = 'game-over';

/** A fresh game for `seed`: tapestry 1, an empty score, the loom freshly threaded. */
export function createGame(seed) {
  const rng = createRandom(seed);
  const game = {
    seed,
    rng,
    screen: SCREEN_TITLE,
    tapestryIndex: 0,
    board: freshBoard(rng, patternPool(0)),
    path: [],
    score: 0,
    totalScore: 0,
    combo: 0,
    bestCombo: 0,
    timeLeft: TAPESTRY_SECONDS,
    wordsWoven: 0,
    bestWord: '',
    bestWordPoints: 0,
    feedback: null,
    feedbackKind: 'info',
    wovenLog: [],
    muted: false,
    warned: false,
    finishedAll: false,
    best: 0,
  };
  return game;
}

/** The tapestry the weaver is on right now. */
export function currentTapestry(game) {
  return TAPESTRIES[game.tapestryIndex];
}

/** Points for a word before multipliers: letter values plus a length bonus. */
export function basePoints(word) {
  let sum = 0;
  for (const letter of word) sum += LETTER_POINTS[letter] ?? 1;
  sum += Math.max(0, word.length - MIN_WORD) * 5;
  return sum;
}

/** Does the word obey the current tapestry's pattern card? */
export function matchesPattern(game, word) {
  return currentTapestry(game).pattern.test(word, THEME_FIRE);
}

/** Start (or restart) the current tapestry with a fresh board and a full clock. */
export function startTapestry(game) {
  game.board = freshBoard(game.rng, patternPool(game.tapestryIndex));
  game.path = [];
  game.score = 0;
  game.combo = 0;
  game.timeLeft = TAPESTRY_SECONDS;
  game.warned = false;
  game.feedback = `Tapestry ${game.tapestryIndex + 1} of ${TAPESTRIES.length}: ${currentTapestry(game).name} — follow the pattern card!`;
  game.feedbackKind = 'info';
  game.screen = SCREEN_PLAY;
}

/** Begin a whole new run from tapestry 1. */
export function startRun(game) {
  game.tapestryIndex = 0;
  game.totalScore = 0;
  game.wordsWoven = 0;
  game.bestWord = '';
  game.bestWordPoints = 0;
  game.bestCombo = 0;
  game.wovenLog = [];
  game.finishedAll = false;
  startTapestry(game);
}

/** Add a cell to the woven path when it is a free neighbour of the path's end. */
export function addToPath(game, row, col) {
  if (game.screen !== SCREEN_PLAY) return false;
  if (game.path.some(([r, c]) => r === row && c === col)) return false;
  if (game.path.length > 0) {
    const last = game.path[game.path.length - 1];
    if (!areNeighbours(last, [row, col])) return false;
  }
  if (game.path.length >= 8) return false;
  game.path.push([row, col]);
  return true;
}

/** The word the current path spells. */
export function pathWord(game) {
  return wordOfPath(game.board, game.path);
}

/** Clear the path without submitting it. */
export function clearPath(game) {
  game.path = [];
}

/**
 * Weave the path in as a word. Returns a result object the renderer and the
 * sounds read: { kind, word, points, detail }. Kinds: 'pattern' (full points,
 * combo grows), 'break' (real word, wrong pattern, 5 points, combo lost),
 * 'invalid' (not a word, combo lost), 'short' (under 3 letters).
 */
export function submitPath(game) {
  if (game.screen !== SCREEN_PLAY) return { kind: 'noop', word: '', points: 0 };
  const word = pathWord(game);
  const wovenPath = [...game.path];
  game.path = [];
  if (word.length < MIN_WORD) {
    game.feedback = `"${word || '—'}" is too short — weave at least ${MIN_WORD} letters.`;
    game.feedbackKind = 'bad';
    game.combo = 0;
    return { kind: 'short', word, points: 0 };
  }
  if (!WORD_SET.has(word)) {
    game.feedback = `"${word}" is not in the loom's word list. Combo lost.`;
    game.feedbackKind = 'bad';
    game.combo = 0;
    return { kind: 'invalid', word, points: 0 };
  }
  const patternOk = matchesPattern(game, word);
  if (!patternOk) {
    const points = 5;
    game.score += points;
    game.totalScore += points;
    game.wordsWoven += 1;
    game.combo = 0;
    game.feedback = `"${word}" is a word, but it BREAKS THE PATTERN — only ${points} points.`;
    game.feedbackKind = 'break';
    game.wovenLog.unshift({ word, points, pattern: false });
    game.wovenLog = game.wovenLog.slice(0, 6);
    weaveOut(game.board, wovenPath, game.rng);
    ensurePatternWord(game.board, patternPool(game.tapestryIndex), game.rng);
    return { kind: 'break', word, points };
  }
  const base = basePoints(word);
  const comboMult = 1 + game.combo * 0.25;
  const points = Math.round(base * 2 * comboMult);
  game.score += points;
  game.totalScore += points;
  game.wordsWoven += 1;
  game.combo += 1;
  game.bestCombo = Math.max(game.bestCombo, game.combo);
  if (points > game.bestWordPoints) {
    game.bestWord = word;
    game.bestWordPoints = points;
  }
  game.feedback = `PATTERN MATCH! "${word}" — ${base} base × 2 pattern × ${comboMult.toFixed(2)} combo = ${points} pts`;
  game.feedbackKind = 'good';
  game.wovenLog.unshift({ word, points, pattern: true });
  game.wovenLog = game.wovenLog.slice(0, 6);
  weaveOut(game.board, wovenPath, game.rng);
  ensurePatternWord(game.board, patternPool(game.tapestryIndex), game.rng);
  return { kind: 'pattern', word, points, base, comboMult };
}

/** Weave a word the autopilot (or a test) names, finding its path on the board. */
export function weaveWord(game, word) {
  const path = findWordPath(game.board, word);
  if (path === null) return null;
  game.path = path;
  return submitPath(game);
}

/** The autopilot's move: the best pattern word the board holds, or any word at all. */
export function autopilotWeave(game) {
  const pool = patternPool(game.tapestryIndex);
  const found = findAnyWord(game.board, pool) ?? findAnyWord(game.board, [...WORD_SET]);
  if (found === null) return null;
  return weaveWord(game, found.word);
}

/**
 * Advance the clock by `dt` seconds. Returns 'tapestry-done' when the target is
 * reached, 'time-up' when the clock runs out short of it, or null.
 */
export function tick(game, dt) {
  if (game.screen !== SCREEN_PLAY) return null;
  game.timeLeft -= dt;
  if (game.timeLeft <= 10 && !game.warned) {
    game.warned = true;
    game.feedback = '10 seconds left on the loom!';
    game.feedbackKind = 'bad';
  }
  if (game.score >= currentTapestry(game).target) {
    if (game.tapestryIndex === TAPESTRIES.length - 1) {
      game.finishedAll = true;
      game.screen = SCREEN_GAME_OVER;
      return 'time-up';
    }
    game.tapestryIndex += 1;
    game.screen = SCREEN_TAPESTRY_DONE;
    return 'tapestry-done';
  }
  if (game.timeLeft <= 0) {
    game.timeLeft = 0;
    game.screen = SCREEN_GAME_OVER;
    return 'time-up';
  }
  return null;
}

/** Move on from the tapestry-complete screen into the next tapestry. */
export function continueRun(game) {
  startTapestry(game);
}

/** The rank title for the run so far. */
export function runRankTitle(game) {
  return rankTitle(game.totalScore);
}
