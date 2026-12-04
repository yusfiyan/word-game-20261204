// WORDLOOM v2 — the loom's rules: board size, letter values, the seven
// tapestries and the pattern card each one demands. The heart of v2 is THE
// THREAD: every woven word must start on the last letter of the previous
// word, so words chain into one long thread. A pattern card now also demands
// a SHAPE (a bend in the path) or a hard constraint (exactly five letters,
// a key letter), not just a letter class — the twist is how you play, not
// just what you spell.
export const COLS = 5;
export const ROWS = 5;
export const MIN_WORD = 3;
export const MAX_WORD = 8;
export const TAPESTRY_SECONDS = 90;
export const BEST_KEY = 'wordloom.best';
export const KNOTS_PER_TAPESTRY = 1;
export const CHAIN_STEP = 0.3;

/** Letter values: common letters are cheap, rare ones pay for the trouble. */
export const LETTER_POINTS = {
  A: 1, E: 1, I: 1, O: 1, U: 1, L: 1, N: 1, S: 1, T: 1, R: 1,
  D: 2, G: 2,
  B: 3, C: 3, M: 3, P: 3,
  F: 4, H: 4, V: 4, W: 4, Y: 4,
  K: 5,
  J: 8, X: 8,
  Q: 10, Z: 10,
};

/** How often each letter shows up when the loom refills, vowels first. */
export const LETTER_BAG =
  'EEEEEEEEEEEE' + 'AAAAAAAAA' + 'IIIIIIIII' + 'OOOOOOOO' +
  'NNNNNN' + 'RRRRRR' + 'TTTTTT' + 'LLLL' + 'SSSS' + 'UUUU' + 'DDDD' + 'GGGG' +
  'BB' + 'CC' + 'MM' + 'PP' + 'FF' + 'HH' + 'VV' + 'WW' + 'YY' +
  'K' + 'J' + 'X' + 'Q' + 'Z';

/** How many times a path changes direction (a bend needs three tiles). */
export function countBends(path) {
  let bends = 0;
  for (let i = 2; i < path.length; i += 1) {
    const drA = path[i - 1][0] - path[i - 2][0];
    const dcA = path[i - 1][1] - path[i - 2][1];
    const drB = path[i][0] - path[i - 1][0];
    const dcB = path[i][1] - path[i - 1][1];
    if (drA !== drB || dcA !== dcB) bends += 1;
  }
  return bends;
}

/** Does the word hold the same letter twice in a row? */
export function hasDoubleLetter(word) {
  for (let i = 1; i < word.length; i += 1) {
    if (word[i] === word[i - 1]) return true;
  }
  return false;
}

/**
 * The seven tapestries, in the order a weaver climbs them. Each pattern card
 * carries two checks: `poolTest` (word only, used to pick words to hide on
 * the loom) and `test` (word + path, the real rule at weave time).
 */
export const TAPESTRIES = [
  {
    name: 'First Thread',
    target: 50,
    pattern: {
      id: 'any',
      title: 'ANY WORD, 3+ LETTERS',
      rule: 'Weave any real word of 3 or more letters.',
      hint: 'Warm up your fingers. Every word counts.',
      examples: ['CAT', 'LOOM', 'WEAVE', 'THREAD'],
      poolTest: (word) => word.length >= MIN_WORD,
      test: (word) => word.length >= MIN_WORD,
    },
  },
  {
    name: 'River Bend',
    target: 100,
    pattern: {
      id: 'bend',
      title: 'BEND THE PATH TWICE',
      rule: 'The woven path must turn at least twice, like a river.',
      hint: 'Zigzag, do not walk straight. Three turns of the needle.',
      examples: ['RIVER', 'WINDING', 'SNAKE', 'MEANDER'],
      poolTest: (word) => word.length >= 4,
      test: (word, path) => word.length >= 4 && countBends(path) >= 2,
    },
  },
  {
    name: 'Five-Letter Knot',
    target: 160,
    pattern: {
      id: 'five',
      title: 'EXACTLY 5 LETTERS',
      rule: 'Words must be exactly 5 letters long. No more, no less.',
      hint: 'Five is the knot. Count your thread before you weave.',
      examples: ['WEAVE', 'KNOTS', 'FIBRE', 'LOOMS'],
      poolTest: (word) => word.length === 5,
      test: (word) => word.length === 5,
    },
  },
  {
    name: 'Silver Thread',
    target: 240,
    pattern: {
      id: 'key-s',
      title: 'CONTAINS THE LETTER S',
      rule: 'Words must contain the letter S — the silver thread.',
      hint: 'S is the silver thread. Every word must carry it.',
      examples: ['SILVER', 'STONE', 'SILK', 'SUNSET'],
      poolTest: (word) => word.includes('S'),
      test: (word) => word.includes('S'),
    },
  },
  {
    name: 'Singing Thread',
    target: 340,
    pattern: {
      id: 'ing',
      title: 'ENDS IN -ING',
      rule: 'Words must end in -ING.',
      hint: 'Doing words only: weaving, singing, glowing.',
      examples: ['WEAVING', 'SINGING', 'GLOWING', 'RUNNING'],
      poolTest: (word) => word.endsWith('ING'),
      test: (word) => word.endsWith('ING'),
    },
  },
  {
    name: 'Long Weave',
    target: 460,
    pattern: {
      id: 'long',
      title: 'LONG WORDS: 6+ LETTERS',
      rule: 'Words must be 6 letters or longer.',
      hint: 'Stretch across the whole loom for the big harvest.',
      examples: ['WEAVING', 'LANTERN', 'HARVEST', 'MEANDER'],
      poolTest: (word) => word.length >= 6,
      test: (word) => word.length >= 6,
    },
  },
  {
    name: "Master's Knot",
    target: 600,
    pattern: {
      id: 'master',
      title: 'BEND TWICE + 5+ LETTERS',
      rule: 'Words must be 5+ letters AND turn at least twice.',
      hint: 'The master test: a long word that bends like a river.',
      examples: ['WEAVING', 'RIVER', 'MEANDER', 'TWISTED'],
      poolTest: (word) => word.length >= 5,
      test: (word, path) => word.length >= 5 && countBends(path) >= 2,
    },
  },
];

/** Rank titles for the end screen, by total score across all tapestries. */
export function rankTitle(total) {
  if (total >= 2500) return 'LOOM LEGEND';
  if (total >= 1500) return 'MASTER WEAVER';
  if (total >= 800) return 'JOURNEYMAN WEAVER';
  if (total >= 350) return 'APPRENTICE WEAVER';
  return 'THREADLING';
}
