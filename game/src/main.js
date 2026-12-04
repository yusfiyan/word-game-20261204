// WORDLOOM v2's boot and loop: read ?seed=N and ?shot=..., wire input to the
// state machine, tick the 90-second clock, play sounds on every weave, and
// paint the current screen every frame. In shot mode it stages one
// deterministic scene, paints it twice and sets window.__shotReady for the
// screenshot taker.
import { BEST_KEY } from './config.js';
import {
  createGame, startRun, addToPath, clearPath, submitPath, useKnot,
  tick, continueRun, SCREEN_TITLE, SCREEN_HOWTO, SCREEN_PLAY,
  SCREEN_TAPESTRY_DONE, SCREEN_GAME_OVER,
} from './state.js';
import { createInput, ACTION_CONFIRM, ACTION_CLEAR, ACTION_HOWTO, ACTION_MUTE, ACTION_RESTART, ACTION_KNOT } from './input.js';
import { createRenderer, buttonAt as renderButtonAt } from './render.js';
import { stageShot } from './shots.js';
import { playPick, playWeave, playPattern, playBreak, playSnap, playKnot, playInvalid, playTapestryDone, playTimeWarning, ensureAudio } from './audio.js';

const MAX_FRAME = 0.25;
const LOW_TIME_WARNING = 10;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const game = createGame(seed);
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function announce(message) {
  status.textContent = message;
}

/** Play the right sound for a submit result, unless the weaver muted the loom. */
function soundFor(result) {
  if (game.muted) return;
  if (result === null) return;
  if (result.kind === 'pattern') {
    playWeave(game.combo);
    playPattern();
  } else if (result.kind === 'break') playBreak();
  else if (result.kind === 'snap') playSnap();
  else if (result.kind === 'invalid' || result.kind === 'short') playInvalid();
}

function runShot(name) {
  const scene = stageShot(name, game);
  let painted = 0;
  function paint() {
    renderer.draw(game, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let best = readBest();
  let last = performance.now();
  let accumulator = 0;
  let lowTimeWarned = false;

  function beginRun() {
    ensureAudio();
    startRun(game);
    lowTimeWarned = false;
    announce('Playing. Weave a word that fits the pattern card — and mind the thread.');
  }

  function endRun() {
    if (game.totalScore > best) {
      best = game.totalScore;
      saveBest(best);
    }
    announce(game.finishedAll
      ? `Loom Legend! All seven tapestries woven. Total score ${game.totalScore}.`
      : `Time ran out. Total score ${game.totalScore}. Best ${best}.`);
  }

  function submitCurrentPath() {
    if (game.screen !== SCREEN_PLAY) return;
    if (game.path.length === 0) return;
    const result = submitPath(game);
    soundFor(result);
  }

  function handleAction(bits) {
    if (bits & ACTION_MUTE) {
      game.muted = !game.muted;
      announce(game.muted ? 'Sound off.' : 'Sound on.');
      return;
    }
    if (bits & ACTION_RESTART) {
      if (game.screen === SCREEN_PLAY || game.screen === SCREEN_TAPESTRY_DONE || game.screen === SCREEN_GAME_OVER) {
        beginRun();
      }
      return;
    }
    if (bits & ACTION_KNOT) {
      if (game.screen === SCREEN_PLAY) {
        if (useKnot(game) && !game.muted) playKnot();
      }
      return;
    }
    if (bits & ACTION_HOWTO) {
      if (game.screen === SCREEN_HOWTO) game.screen = SCREEN_PLAY;
      else if (game.screen === SCREEN_PLAY || game.screen === SCREEN_TITLE) game.screen = SCREEN_HOWTO;
      return;
    }
    if (bits & ACTION_CLEAR) {
      if (game.screen === SCREEN_PLAY) clearPath(game);
      return;
    }
    if (bits & ACTION_CONFIRM) {
      ensureAudio();
      if (game.screen === SCREEN_TITLE || game.screen === SCREEN_GAME_OVER) beginRun();
      else if (game.screen === SCREEN_TAPESTRY_DONE) continueRun(game);
      else if (game.screen === SCREEN_HOWTO) game.screen = SCREEN_PLAY;
      else if (game.screen === SCREEN_PLAY) submitCurrentPath();
    }
  }

  function handleTile(row, col) {
    if (game.screen !== SCREEN_PLAY) return;
    ensureAudio();
    if (addToPath(game, row, col) && !game.muted) playPick(game.path.length);
  }

  function handleCanvasTap(x, y) {
    if (game.screen === SCREEN_TITLE || game.screen === SCREEN_GAME_OVER) {
      handleAction(ACTION_CONFIRM);
      return;
    }
    if (game.screen === SCREEN_TAPESTRY_DONE) {
      handleAction(ACTION_CONFIRM);
      return;
    }
    if (game.screen === SCREEN_HOWTO) {
      game.screen = SCREEN_PLAY;
      return;
    }
    if (game.screen === SCREEN_PLAY) {
      const button = renderButtonAt(x, y);
      if (button === 'mute') handleAction(ACTION_MUTE);
      else if (button === 'knot') handleAction(ACTION_KNOT);
      else if (button === 'howto') handleAction(ACTION_HOWTO);
      else if (button === 'restart') handleAction(ACTION_RESTART);
    }
  }

  createInput(canvas, {
    onTile: handleTile,
    onSubmit: submitCurrentPath,
    onAction: handleAction,
    onCanvasTap: handleCanvasTap,
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.screen === SCREEN_PLAY) {
      game.screen = SCREEN_HOWTO;
      announce('Paused — press H to return to the loom.');
    }
  });

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    while (accumulator >= 1 / 60) {
      accumulator -= 1 / 60;
      if (game.screen === SCREEN_PLAY) {
        const event = tick(game, 1 / 60);
        if (game.timeLeft <= LOW_TIME_WARNING && !lowTimeWarned && game.screen === SCREEN_PLAY) {
          lowTimeWarned = true;
          if (!game.muted) playTimeWarning();
        }
        if (event === 'tapestry-done') {
          if (!game.muted) playTapestryDone();
          announce(`Tapestry complete! Next: ${game.tapestryIndex + 1} of 7.`);
        } else if (event === 'time-up') {
          endRun();
        }
      }
    }
    renderer.draw(game, game.screen, best);
  }

  announce('WORDLOOM. Press Enter or click to start weaving.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
