// WORDLOOM v2's state machine: title, how-to, play, tapestry-complete and
// game-over, plus THE THREAD — the rule that makes v2 a different game. One
// continuous thread runs through every tapestry: the first word of a tapestry
// may start anywhere, but every word after it MUST start on the last letter
// of the previous word. Chaining words keeps the thread alive and grows the
// combo; a word that starts on the wrong letter SNAPS the thread (no points,
// combo lost, the thread re-anchors to that word's last letter). Once per
// tapestry a KNOT lets the next word start on any letter. Scoring is letter
// values plus a length bonus, doubled for a pattern match, times the chain.
import {
  COLS, ROWS, MIN_WORD, MAX_WORD, LETTER_POINTS, TAPESTRIES,
  TAPESTRY_SECONDS, CHAIN_STEP, KNOTS_PER_TAPESTRY, rankTitle,
} from './config.js';
import { WORD_SET, patternPool } from './words.js';
import {
  createRandom, freshBoard, weaveOut, ensureChainWord, wordOfPath,
  areNeighbours, findAnyWord, findWordPath, solveBoard,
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
    bestChain: 0,
    threadLetter: null,
    knots: KNOTS_PER_TAPESTRY,
    knotArmed: false,
    timeLeft: TAPESTRY_SECONDS,
    wordsWoven: 0,
    snaps: 0,
    knotsUsed: 0,
    bestWord: '',
    bestWordPoints: 0,
    feedback: null,
    feedbackKind: 'info',
    popup: null,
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

/** How many bends the current pattern card demands in a woven path. */
export function patternMinBends(game) {
  const id = currentTapestry(game).pattern.id;
  return id === 'bend' || id === 'master' ? 2 : 0;
}

/** Points for a word before multipliers: letter values plus a length bonus. */
export function basePoints(word) {
  let sum = 0;
  for (const letter of word) sum += LETTER_POINTS[letter] ?? 1;
  sum += Math.max(0, word.length - MIN_WORD) * 5;
  return sum;
}

/** Does the word obey the current tapestry's pattern card, along this path? */
export function matchesPattern(game, word, path) {
  return currentTapestry(game).pattern.test(word, path);
}

/** Start (or restart) the current tapestry with a fresh board and a full clock. */
export function startTapestry(game) {
  game.board = freshBoard(game.rng, patternPool(game.tapestryIndex), patternMinBends(game));
  game.path = [];
  game.score = 0;
  game.combo = 0;
  game.threadLetter = null;
  game.knots = KNOTS_PER_TAPESTRY;
  game.knotArmed = false;
  game.popup = null;
  game.timeLeft = TAPESTRY_SECONDS;
  game.warned = false;
  game.feedback = `Tapestry ${game.tapestryIndex + 1} of ${TAPESTRIES.length}: ${currentTapestry(game).name} — follow the pattern card, and mind the thread!`;
  game.feedbackKind = 'info';
  game.screen = SCREEN_PLAY;
}

/** Begin a whole new run from tapestry 1. */
export function startRun(game) {
  game.tapestryIndex = 0;
  game.totalScore = 0;
  game.wordsWoven = 0;
  game.snaps = 0;
  game.knotsUsed = 0;
  game.bestWord = '';
  game.bestWordPoints = 0;
  game.bestChain = 0;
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
  if (game.path.length >= MAX_WORD) return false;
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
 * Tie a knot: the next word may start on any letter. One knot per tapestry.
 * A knot is spent only by a real woven word, never by a misspelling.
 */
export function useKnot(game) {
  if (game.screen !== SCREEN_PLAY) return false;
  if (game.knots <= 0 || game.knotArmed) return false;
  game.knots -= 1;
  game.knotsUsed += 1;
  game.knotArmed = true;
  game.feedback = 'Knot tied! Your next word can start with ANY letter — the thread re-anchors to it.';
  game.feedbackKind = 'info';
  return true;
}

/** After a weave, make sure the thread can keep going from its new letter. */
function rethread(game) {
  ensureChainWord(
    game.board,
    patternPool(game.tapestryIndex),
    game.threadLetter,
    game.rng,
    patternMinBends(game),
  );
}

/**
 * Weave the path in as a word. Returns a result object the renderer and the
 * sounds read: { kind, word, points, detail }. Kinds: 'pattern' (full
 * points, chain grows), 'break' (right letter, wrong pattern, 5 points,
 * chain lost), 'snap' (wrong first letter, 0 points, chain lost, thread
 * re-anchors), 'invalid' (not a word, chain lost), 'short' (under 3 letters).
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
    game.feedback = `"${word}" is not in the loom's word list. Chain lost.`;
    game.feedbackKind = 'bad';
    game.combo = 0;
    return { kind: 'invalid', word, points: 0 };
  }
  const required = game.threadLetter;
  const threadOk = game.knotArmed || required === null || word[0] === required;
  const wasKnot = game.knotArmed;
  game.knotArmed = false;
  if (!threadOk) {
    game.snaps += 1;
    game.combo = 0;
    game.threadLetter = word[word.length - 1];
    game.feedback = `THREAD SNAPPED! "${word}" starts with ${word[0]}, not ${required} — 0 points. The thread re-anchors to ${game.threadLetter}.`;
    game.feedbackKind = 'snap';
    game.popup = { text: 'THREAD SNAPPED!', kind: 'snap', ttl: 1.4 };
    game.wovenLog.unshift({ word, points: 0, pattern: false, snap: true });
    game.wovenLog = game.wovenLog.slice(0, 6);
    weaveOut(game.board, wovenPath, game.rng);
    rethread(game);
    return { kind: 'snap', word, points: 0 };
  }
  const patternOk = matchesPattern(game, word, wovenPath);
  if (!patternOk) {
    const points = 5;
    game.score += points;
    game.totalScore += points;
    game.wordsWoven += 1;
    game.combo = 0;
    game.threadLetter = word[word.length - 1];
    game.feedback = `"${word}" is a word, but it BREAKS THE PATTERN — only ${points} points. Thread moves to ${game.threadLetter}.`;
    game.feedbackKind = 'break';
    game.popup = { text: `+${points} (pattern break)`, kind: 'break', ttl: 1.4 };
    game.wovenLog.unshift({ word, points, pattern: false, snap: false });
    game.wovenLog = game.wovenLog.slice(0, 6);
    weaveOut(game.board, wovenPath, game.rng);
    rethread(game);
    return { kind: 'break', word, points };
  }
  const base = basePoints(word);
  const comboMult = 1 + game.combo * CHAIN_STEP;
  const points = Math.round(base * 2 * comboMult);
  game.score += points;
  game.totalScore += points;
  game.wordsWoven += 1;
  game.combo += 1;
  game.bestChain = Math.max(game.bestChain, game.combo);
  game.threadLetter = word[word.length - 1];
  if (points > game.bestWordPoints) {
    game.bestWord = word;
    game.bestWordPoints = points;
  }
  game.feedback = `PATTERN MATCH! "${word}" — ${base} base × 2 pattern × ${comboMult.toFixed(2)} chain = ${points} pts${wasKnot ? ' (knot)' : ''}. Thread moves to ${game.threadLetter}.`;
  game.feedbackKind = 'good';
  game.popup = { text: `+${points}`, kind: 'good', ttl: 1.4 };
  game.wovenLog.unshift({ word, points, pattern: true, snap: false });
  game.wovenLog = game.wovenLog.slice(0, 6);
  weaveOut(game.board, wovenPath, game.rng);
  rethread(game);
  return { kind: 'pattern', word, points, base, comboMult };
}

/** Weave a word the autopilot (or a test) names, finding its path on the board. */
export function weaveWord(game, word) {
  const path = findWordPath(game.board, word);
  if (path === null) return null;
  game.path = path;
  return submitPath(game);
}

/** Weave an exact path (the solver's own), without re-finding it. */
export function weavePath(game, path) {
  game.path = path.map(([r, c]) => [r, c]);
  return submitPath(game);
}

/**
 * The autopilot's move: the best pattern word the board holds that also
 * starts on the thread's letter. When none is on the board, weave any word
 * that starts on the thread letter (5 points, thread moves on); when even
 * that fails, spend the knot and weave any pattern word.
 */
export function autopilotWeave(game) {
  const pattern = currentTapestry(game).pattern;
  const thread = game.knotArmed ? null : game.threadLetter;
  const rank = (word, path) => basePoints(word) * 2 + word.length * 10;
  const patternOnThread = (word, path) => {
    if (!WORD_SET.has(word)) return false;
    if (thread !== null && word[0] !== thread) return false;
    return pattern.test(word, path);
  };
  let found = solveBoard(game.board, patternOnThread, rank);
  if (found !== null) return weavePath(game, found.path);
  if (thread !== null) {
    const anyOnThread = (word) => WORD_SET.has(word) && word[0] === thread;
    found = solveBoard(game.board, anyOnThread, (word) => word.length);
    if (found !== null) return weavePath(game, found.path);
    if (game.knots > 0) useKnot(game);
    const anyPattern = (word, path) => WORD_SET.has(word) && pattern.test(word, path);
    found = solveBoard(game.board, anyPattern, rank);
    if (found !== null) return weavePath(game, found.path);
  }
  return null;
}

/**
 * Advance the clock by `dt` seconds. Returns 'tapestry-done' when the target
 * is reached, 'time-up' when the clock runs out short of it, or null.
 */
export function tick(game, dt) {
  if (game.popup !== null) {
    game.popup.ttl -= dt;
    if (game.popup.ttl <= 0) game.popup = null;
  }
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
