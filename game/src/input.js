// WORDLOOM v2 input: drag or click across neighbouring tiles to weave a
// path, release to submit it; keyboard for everything else, including K for
// the knot. The canvas is drawn at a fixed 1280x720 and scaled by CSS, so
// pointer positions are mapped back to that logical size before they are
// turned into board cells.
import { COLS, ROWS } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_CLEAR = 2;
export const ACTION_HOWTO = 4;
export const ACTION_MUTE = 8;
export const ACTION_RESTART = 16;
export const ACTION_KNOT = 32;

export const LOGICAL_WIDTH = 1280;
export const LOGICAL_HEIGHT = 720;

/** Board geometry, shared with the renderer so clicks land on the same tiles. */
export const BOARD_X = 60;
export const BOARD_Y = 110;
export const TILE = 92;
export const GAP = 10;

/** Which board cell sits under logical point (x, y), or null when it is off-board. */
export function cellAt(x, y) {
  const col = Math.floor((x - BOARD_X) / (TILE + GAP));
  const row = Math.floor((y - BOARD_Y) / (TILE + GAP));
  if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return null;
  const insideX = x - (BOARD_X + col * (TILE + GAP));
  const insideY = y - (BOARD_Y + row * (TILE + GAP));
  if (insideX < 0 || insideX > TILE || insideY < 0 || insideY > TILE) return null;
  return [row, col];
}

/**
 * Attach pointer and keyboard listeners to `canvas`. The caller reads the
 * path events through the callbacks: onTile(row, col) when a tile joins the
 * path, onSubmit() when the pointer is released, onAction(bits) for keyboard
 * actions. Returns a detach function.
 */
export function createInput(canvas, hooks) {
  let dragging = false;
  let lastCell = null;

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    return [
      ((event.clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      ((event.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    ];
  }

  function press(event) {
    event.preventDefault();
    const [x, y] = toLogical(event);
    const cell = cellAt(x, y);
    dragging = true;
    lastCell = cell;
    if (cell !== null) hooks.onTile(cell[0], cell[1]);
    else hooks.onCanvasTap(x, y);
  }

  function move(event) {
    if (!dragging) return;
    event.preventDefault();
    const [x, y] = toLogical(event);
    const cell = cellAt(x, y);
    if (cell === null) return;
    if (lastCell !== null && lastCell[0] === cell[0] && lastCell[1] === cell[1]) return;
    lastCell = cell;
    hooks.onTile(cell[0], cell[1]);
  }

  function release(event) {
    if (!dragging) return;
    dragging = false;
    lastCell = null;
    if (event) event.preventDefault();
    hooks.onSubmit();
  }

  function key(event) {
    const k = event.key;
    if (k === 'Enter' || k === ' ') {
      event.preventDefault();
      hooks.onAction(ACTION_CONFIRM);
    } else if (k === 'Backspace' || k === 'Escape') {
      event.preventDefault();
      hooks.onAction(ACTION_CLEAR);
    } else if (k === 'h' || k === 'H') {
      hooks.onAction(ACTION_HOWTO);
    } else if (k === 'm' || k === 'M') {
      hooks.onAction(ACTION_MUTE);
    } else if (k === 'r' || k === 'R') {
      hooks.onAction(ACTION_RESTART);
    } else if (k === 'k' || k === 'K') {
      hooks.onAction(ACTION_KNOT);
    }
  }

  canvas.addEventListener('pointerdown', press);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', release);
  window.addEventListener('keydown', key);

  return function detach() {
    canvas.removeEventListener('pointerdown', press);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', release);
    canvas.removeEventListener('pointercancel', release);
    canvas.removeEventListener('pointerleave', release);
    window.removeEventListener('keydown', key);
  };
}
