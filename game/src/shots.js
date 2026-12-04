// The screenshot scenes behind ?shot=start|play|pattern|end. Each one plays
// the real rules forward from a fresh game with the same seed, steered by the
// same autopilot a player could use, so every frame is what a short game
// really looks like and the same seed always gives the same frame. The play
// shot leaves a long word half-woven on the board — the thread line, the
// glowing thread tiles and the points popup all visible at once.
import {
  autopilotWeave, startRun, startTapestry, tick, basePoints,
  SCREEN_TITLE, SCREEN_PLAY,
} from './state.js';
import { solveBoard } from './board.js';
import { WORD_SET } from './words.js';

const PLAY_WEAVES = 2;
const PATTERN_WEAVES = 3;
const MAX_TICKS = 1200;

/** Leave a word half-woven on the board: the first 4 tiles of a pattern word. */
function leavePathInProgress(game) {
  const pattern = game.board;
  const found = solveBoard(
    pattern,
    (word, path) => WORD_SET.has(word) && word.length >= 5,
    (word) => word.length * 10 + basePoints(word),
  );
  if (found === null) return;
  const cut = found.path.slice(0, Math.min(4, found.path.length));
  game.path = cut;
}

/**
 * Set `game` to the named scene and return the screen to draw over it and
 * the best score to show. Unknown names stage the title, like the start scene.
 */
export function stageShot(name, game) {
  if (name === 'play') {
    // River Bend (tapestry 2): two pattern words woven, then a long word
    // half-drawn, its thread glowing, the popup still floating.
    startRun(game);
    game.tapestryIndex = 1;
    startTapestry(game);
    for (let i = 0; i < PLAY_WEAVES; i += 1) autopilotWeave(game);
    leavePathInProgress(game);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'pattern') {
    // Five-Letter Knot (tapestry 3): three pattern words woven, a hot chain,
    // and a fresh pattern-match feedback line on screen.
    startRun(game);
    game.tapestryIndex = 2;
    startTapestry(game);
    for (let i = 0; i < PATTERN_WEAVES; i += 1) autopilotWeave(game);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    // A whole run, all seven tapestries, played by the autopilot to the end
    // screen: tapestry count, best word and rank name all on show.
    startRun(game);
    let ticks = 0;
    while (game.screen !== 'game-over' && ticks < MAX_TICKS) {
      if (game.screen === SCREEN_PLAY) {
        autopilotWeave(game);
        tick(game, 0.5);
      } else if (game.screen === 'tapestry-done') {
        startTapestry(game);
      }
      ticks += 1;
    }
    return { screen: game.screen, best: game.totalScore };
  }
  startRun(game);
  return { screen: SCREEN_TITLE, best: 0 };
}
