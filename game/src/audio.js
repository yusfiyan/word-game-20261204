// WORDLOOM's sounds: WebAudio oscillator beeps and chimes only. No audio files,
// no network, nothing downloaded. A mute flag lives on the game state; this module
// only turns note names into sound when it is allowed to.
let audioContext = null;

/** Lazily create the one shared AudioContext (browsers want a user gesture first). */
export function ensureAudio() {
  if (audioContext === null) {
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      audioContext = new Ctor();
    } catch {
      audioContext = null;
    }
  }
  if (audioContext !== null && audioContext.state === 'suspended') {
    audioContext.resume().catch(() => {});
  }
  return audioContext;
}

/** Play one short oscillator note: frequency in Hz, seconds long, soft sine. */
function note(freq, seconds, when = 0, type = 'sine', volume = 0.12) {
  const ctx = ensureAudio();
  if (ctx === null) return;
  const start = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + seconds + 0.05);
}

/** A tile picked up: a soft tick that rises with the path's length. */
export function playPick(step) {
  note(420 + step * 40, 0.09, 0, 'sine', 0.08);
}

/** A word woven in: a little three-note chime, higher when the combo is hot. */
export function playWeave(combo) {
  const base = 523 * (1 + Math.min(combo, 8) * 0.06);
  note(base, 0.14);
  note(base * 1.25, 0.14, 0.09);
  note(base * 1.5, 0.22, 0.18);
}

/** A pattern match: a bright fanfare, the game's happiest sound. */
export function playPattern() {
  note(659, 0.12);
  note(784, 0.12, 0.09);
  note(988, 0.2, 0.18);
  note(1319, 0.28, 0.27, 'sine', 0.1);
}

/** A word that breaks the pattern: a low, flat buzz. */
export function playBreak() {
  note(196, 0.22, 0, 'sawtooth', 0.05);
}

/** Not a word at all: two dull thuds. */
export function playInvalid() {
  note(160, 0.12, 0, 'square', 0.05);
  note(120, 0.16, 0.12, 'square', 0.05);
}

/** A tapestry finished: a rising arpeggio across the whole loom. */
export function playTapestryDone() {
  [523, 659, 784, 1047, 1319].forEach((freq, i) => note(freq, 0.22, i * 0.1));
}

/** Time running out: three warning ticks. */
export function playTimeWarning() {
  note(880, 0.08, 0, 'square', 0.04);
  note(880, 0.08, 0.18, 'square', 0.04);
  note(880, 0.08, 0.36, 'square', 0.04);
}
