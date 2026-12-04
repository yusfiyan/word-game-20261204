// A tiny static server for WORDLOOM v2's game/ folder (Node 22, standard
// library only): `node serve.ts` serves game/ on http://localhost:8080, or on
// the port you pass (`node serve.ts --port 9000`, or PORT=9000). It sends the
// MIME types a browser game needs, refuses any path that escapes game/, and
// does nothing else clever: a development convenience, not a web server.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const gameRoot = resolve(fileURLToPath(new URL('./game', import.meta.url)));

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

/** Pick the port: --port N wins, then PORT, then 8080. */
function pickPort(): number {
  const argv = process.argv.slice(2);
  const flag = argv.indexOf('--port');
  const candidates = [
    flag === -1 ? undefined : Number(argv[flag + 1]),
    Number(process.env.PORT),
  ];
  for (const value of candidates) {
    if (Number.isInteger(value) && value > 0 && value < 65536) return value;
  }
  return 8080;
}

/** Resolve a request path inside gameRoot, or null when it escapes or is bad. */
function fileFor(pathname: string): string | null {
  let path = pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (path.endsWith('/')) path += 'index.html';
  const file = resolve(join(gameRoot, normalize(path)));
  if (file !== gameRoot && !file.startsWith(gameRoot + sep)) return null;
  return file;
}

const port = pickPort();

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const file = fileFor(url.pathname);
  if (file === null) {
    response.writeHead(400).end('bad request');
    return;
  }
  let size: number;
  try {
    const stats = statSync(file);
    if (!stats.isFile()) throw new Error('not a file');
    size = stats.size;
  } catch {
    response.writeHead(404).end('not found');
    return;
  }
  response.writeHead(200, {
    'content-type': MIME.get(extname(file).toLowerCase()) ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => {
  console.log(`WORDLOOM v2's game/ is on http://localhost:${port}`);
});
