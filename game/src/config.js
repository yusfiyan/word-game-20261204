// WORDLOOM configuration: the loom's size, the letter values, the seven tapestries
// (levels) and the pattern card each one demands. Nothing here is copied from any
// other game: the pattern-card twist is the heart of WORDLOOM.
export const COLS = 5;
export const ROWS = 5;
export const MIN_WORD = 3;
export const MAX_WORD = 8;
export const TAPESTRY_SECONDS = 90;
export const BEST_KEY = 'wordloom.best';

/** Letter values, in the spirit of classic tile games but WORDLOOM's own table. */
export const LETTER_POINTS = {
  A: 1, E: 1, I: 1, O: 1, U: 1, L: 1, N: 1, S: 1, T: 1, R: 1,
  D: 2, G: 2,
  B: 3, C: 3, M: 3, P: 3,
  F: 4, H: 4, V: 4, W: 4, Y: 4,
  K: 5,
  J: 8, X: 8,
  Q: 10, Z: 10,
};

/** How often each letter appears when the loom refills, weighted toward vowels. */
export const LETTER_BAG =
  'EEEEEEEEEEEE' + 'AAAAAAAAA' + 'IIIIIIIII' + 'OOOOOOOO' +
  'NNNNNN' + 'RRRRRR' + 'TTTTTT' + 'LLLL' + 'SSSS' + 'UUUU' + 'DDDD' + 'GGGG' +
  'BB' + 'CC' + 'MM' + 'PP' + 'FF' + 'HH' + 'VV' + 'WW' + 'YY' +
  'K' + 'J' + 'X' + 'Q' + 'Z';

/** Does the word hold the same letter twice in a row? */
export function hasDoubleLetter(word) {
  for (let i = 1; i < word.length; i += 1) {
    if (word[i] === word[i - 1]) return true;
  }
  return false;
}

/** The seven tapestries, in the order a weaver climbs them. Each names its pattern
 *  card: the rule a woven word must obey to earn full points. */
export const TAPESTRIES = [
  {
    name: "First Thread",
    target: 60,
    pattern: {
      id: 'any',
      title: 'ANY WORD, 3+ LETTERS',
      rule: 'Weave any real word of 3 or more letters.',
      hint: 'Warm up your fingers. Every word counts.',
      examples: ['CAT', 'LOOM', 'WEAVE', 'THREAD'],
      test: (word) => word.length >= MIN_WORD,
    },
  },
  {
    name: "Apprentice's Cloth",
    target: 120,
    pattern: {
      id: 'double',
      title: 'DOUBLE LETTER',
      rule: 'Words must hold a double letter: LL, EE, OO, SS...',
      hint: 'Look for twins hiding in the cloth.',
      examples: ['LETTER', 'APPLE', 'BUTTER', 'WOOL'],
      test: (word) => hasDoubleLetter(word),
    },
  },
  {
    name: 'Market Day',
    target: 200,
    pattern: {
      id: 'ing',
      title: 'ENDS IN -ING',
      rule: 'Words must end in -ING.',
      hint: 'Doing words only: weaving, singing, glowing.',
      examples: ['WEAVING', 'SINGING', 'GLOWING', 'RUNNING'],
      test: (word) => word.endsWith('ING'),
    },
  },
  {
    name: 'Harvest Weave',
    target: 300,
    pattern: {
      id: 'long',
      title: 'LONG WORDS: 5+ LETTERS',
      rule: 'Words must be 5 letters or longer.',
      hint: 'Stretch across the loom for the big harvest.',
      examples: ['HARVEST', 'GARDEN', 'LANTERN', 'MEADOW'],
      test: (word) => word.length >= 5,
    },
  },
  {
    name: 'Starlight Tapestry',
    target: 420,
    pattern: {
      id: 'qu',
      title: 'CONTAINS QU',
      rule: 'Words must contain QU.',
      hint: 'The rarest thread shines brightest.',
      examples: ['QUILT', 'QUEST', 'QUICK', 'QUIET'],
      test: (word) => word.includes('QU'),
    },
  },
  {
    name: "Dragon's Brocade",
    target: 560,
    pattern: {
      id: 'fire',
      title: 'FIRE & LIGHT WORDS',
      rule: 'Words must come from the fire-and-light list.',
      hint: 'Flame, ember, spark, glow — weave the light.',
      examples: ['FLAME', 'EMBER', 'SPARK', 'GLOW'],
      test: (word, themeWords) => themeWords.has(word),
    },
  },
  {
    name: "Master's Loom",
    target: 750,
    pattern: {
      id: 'master',
      title: 'DOUBLE + LONG',
      rule: 'Words must be 5+ letters AND hold a double letter.',
      hint: 'The master test: long words with a twin inside.',
      examples: ['WEAVING', 'LETTERS', 'BUTTER', 'GLOWING'],
      test: (word) => word.length >= 5 && hasDoubleLetter(word),
    },
  },
];

/** Rank titles for the end screen, by total score across all tapestries. */
export function rankTitle(total) {
  if (total >= 2000) return 'LOOM LEGEND';
  if (total >= 1200) return 'MASTER WEAVER';
  if (total >= 700) return 'JOURNEYMAN WEAVER';
  if (total >= 300) return 'APPRENTICE WEAVER';
  return 'THREADLING';
}
