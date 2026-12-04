// WORDLOOM v2's hand-in program (Node 22, standard library only). The game
// is this directory's game/ folder — plain static files a desktop browser
// loads offline (game/index.html and its ES modules, no library, no network
// request) — and this program hands it in: it copies game/ and screenshots/
// from beside this file to /output and writes /output/dossier.json, the
// summary the judge reads, with the vendored make.fun library.
//
// WORDLOOM v2 is a word game built on THE THREAD: a 5x5 loom of letter tiles
// where you weave words by dragging across neighbouring tiles, and every word
// after the first MUST start on the last letter of the previous word — break
// the chain and the thread snaps, 0 points, combo lost. Each of the seven
// tapestries has a pattern card (bend the path twice, exactly 5 letters, a
// word with S, ends in -ING, 6+ letters, or both) that a word must fit to earn
// double points. One knot per tapestry lets the next word start on any
// letter. 90 seconds per tapestry, gravity refill, WebAudio chimes, a best
// score kept in localStorage.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The caps the scorer enforces (from the kit's gate): only text_max_bytes
// shapes the dossier's bytes; the rest refuse an entry the scorer would
// refuse — more than 4 screenshots or one over 256 KiB; more than 993 files
// in game/ or 48 MiB of game files in all, or a path under game/ over 1000
// bytes. game/ counts beside /output's own 1000-entry cap, its screenshots/
// and dossier.json.
const caps: DossierCaps = Object.freeze({
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; this report lists every one, so
  // a local run (above) shows them all before you submit. The grader keeps a
  // run's output from you, so the local run is where you read this.
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

// ---- refusal report: every reason buildDossier would refuse, listed at once ----

type TreeWalk = {
  entries: number;
  totalBytes: number;
  files: { rel: string; bytes: number }[];
  dirs: string[];
  odd: string[];
  longPaths: string[];
  topCounts: Map<string, number>;
};

const fmt = (v: number): string => v.toLocaleString('en-US');

/** Walk `root` recursively and collect the counts buildDossier cares about. */
function walk(root: string, maxPathBytes: number): TreeWalk {
  const result: TreeWalk = {
    entries: 0,
    totalBytes: 0,
    files: [],
    dirs: [],
    odd: [],
    longPaths: [],
    topCounts: new Map(),
  };
  const visit = (dir: string, rel: string) => {
    let listing;
    try {
      listing = readdirSync(dir, { withFileTypes: true });
    } catch {
      result.odd.push(`${rel === '' ? 'game/' : `game/${rel}/`} cannot be read`);
      return;
    }
    for (const entry of listing) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (Buffer.byteLength(path) > maxPathBytes) {
        result.longPaths.push(`game/${path} is a path of ${fmt(Buffer.byteLength(path))} bytes (max ${fmt(maxPathBytes)})`);
      }
      result.entries += 1;
      const top = path.split('/')[0]!;
      result.topCounts.set(top, (result.topCounts.get(top) ?? 0) + 1);
      const stat = lstatSync(join(dir, entry.name));
      if (stat.isDirectory()) {
        result.dirs.push(path);
        visit(join(dir, entry.name), path);
      } else if (stat.isFile()) {
        result.files.push({ rel: path, bytes: stat.size });
        result.totalBytes += stat.size;
      } else {
        result.odd.push(`game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
    }
  };
  visit(root, '');
  return result;
}

/** The first 8 bytes of a file, for the PNG/JPEG magic-number check. */
function headBytes(path: string): Buffer {
  const head = Buffer.alloc(8);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, head, 0, 8, 0);
  } finally {
    closeSync(fd);
  }
  return head;
}

/** Every refusal buildDossier would make of the copied entry, as plain lines. */
function findRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  // game/: the tree buildDossier walks.
  const treeDir = join(dir, 'game');
  let tree: TreeWalk | null = null;
  try {
    if (!lstatSync(treeDir).isDirectory()) throw new Error('not a directory');
    tree = walk(treeDir, maxPathBytes);
  } catch {
    found.push('game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
  }
  if (tree !== null) {
    found.push(...tree.odd);
    found.push(...tree.longPaths.slice(0, 5));
    if (tree.longPaths.length > 5) {
      found.push(`... and ${fmt(tree.longPaths.length - 5)} more paths under game/ over ${fmt(maxPathBytes)} bytes`);
    }
    const maxEntries = caps.game_max_files ?? Infinity;
    if (tree.entries > maxEntries) {
      const biggest = [...tree.topCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([top, count]) => `game/${top}/ (${fmt(count)})`);
      found.push(`game/ has ${fmt(tree.entries)} files and directories (max ${fmt(maxEntries)})${biggest.length > 0 ? `; the most in ${biggest.join(', ')}` : ''}`);
    }
    const maxTreeBytes = caps.game_max_bytes ?? Infinity;
    if (tree.totalBytes > maxTreeBytes) {
      const largest = [...tree.files]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3)
        .map((f) => `game/${f.rel} (${fmt(f.bytes)} bytes)`);
      found.push(`game/'s files come to ${fmt(tree.totalBytes)} bytes (max ${fmt(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = tree.files.find((f) => f.rel === 'index.html');
    if (tree.dirs.includes('index.html')) found.push('game/index.html is a directory, not the page');
    else if (index === undefined) found.push('game/index.html is missing (the page a browser opens, at game/\'s root)');
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`game/index.html is ${fmt(index.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: plain files whose names do not start with '.', in name order.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  let shots: string[] = [];
  try {
    if (!lstatSync(shotsDir).isDirectory()) throw new Error('not a directory');
    shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
  } catch {
    found.push('screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  }
  if (shots.length === 0 && found.every((line) => !line.startsWith('screenshots/ is missing'))) {
    found.push('screenshots/ holds no image (the first by name is the cover)');
  }
  if (shots.length > maxShots) {
    found.push(`screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxShots)}): ${shots.join(', ')}`);
  }
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const bytes = lstatSync(path).size;
    if (bytes > maxShotBytes) found.push(`screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(maxShotBytes)})`);
    const head = headBytes(path);
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) {
      found.push(`screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal, numbered, then buildDossier's own words. */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = findRefusals(dir, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still
    // name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  const lines = found.map((line, i) => `  ${i + 1}. ${line}`);
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length} ${found.length === 1 ? 'reason' : 'reasons'}):`,
    ...lines,
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
