// The screenshot scenes behind ?shot=start|play|pattern|end. Each one plays the
// real rules forward from a fresh game with the same seed, steered by the same
// autopilot a player could use (find a word that fits the pattern card and weave
// it), so every frame is what a short game really looks like and the same seed
// always gives the same frame.
import { autopilotWeave, startRun, startTapestry, tick, SCREEN_TITLE, SCREEN_PLAY } from './state.js';

const PLAY_WEAVES = 2;
const PATTERN_WEAVES = 3;
const MAX_TICKS = 600;

/**
 * Set `game` to the named scene and return the screen to draw over it and the
 * best score to show. Unknown names stage the title, like the start scene.
 */
export function stageShot(name, game) {
  if (name === 'play') {
    startRun(game);
    for (let i = 0; i < PLAY_WEAVES; i += 1) autopilotWeave(game);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'pattern') {
    // Market Day (tapestry 3): the -ING pattern card, a hot combo, and a fresh
    // pattern-match feedback line on screen.
    startRun(game);
    game.tapestryIndex = 2;
    startTapestry(game);
    for (let i = 0; i < PATTERN_WEAVES; i += 1) autopilotWeave(game);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    // Weave tapestry 1 to its target, then let the clock carry the game onto
    // the tapestry-complete screen — a real end of a round.
    startRun(game);
    let ticks = 0;
    while (game.screen === SCREEN_PLAY && ticks < MAX_TICKS) {
      autopilotWeave(game);
      tick(game, 0.5);
      ticks += 1;
    }
    return { screen: game.screen, best: game.totalScore };
  }
  startRun(game);
  return { screen: SCREEN_TITLE, best: 0 };
}
