import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer((req, res) => {
  let rawPath = (req.url ?? '/').split('?')[0];
  try {
    rawPath = decodeURIComponent(rawPath);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  const relativePath = rawPath === '/' ? 'index.html' : rawPath.replace(/^\/+/, '');
  const resolvedPath = resolve(ROOT, relativePath);
  const rel = relative(ROOT, resolvedPath);

  if (rel.startsWith('..') || isAbsolute(rel)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let targetPath = resolvedPath;
  if (!existsSync(targetPath) || !statSync(targetPath).isFile()) {
    const spaFallback = resolve(ROOT, 'index.html');
    if (!extname(relativePath) && existsSync(spaFallback)) {
      targetPath = spaFallback;
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
  }

  const ext = extname(targetPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
  createReadStream(targetPath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`Company search running at http://${HOST}:${PORT}`);
});
