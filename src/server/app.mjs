import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCatalog, trackResource, audioResource } from './catalog.mjs';
import { TransferJournal, profiles, serveAudio } from './ranges.mjs';

const SOURCE = fileURLToPath(new URL('../../', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8'
};

function reply(res, status, type, body, head = false) {
  const data = Buffer.from(body);
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': data.length,
    'Cache-Control': 'no-store'
  });
  res.end(head ? undefined : data);
}

function json(res, data) {
  reply(res, 200, types['.json'], JSON.stringify(data));
}

function missing(res) {
  reply(res, 404, 'text/plain; charset=utf-8', '该档案资源不存在。');
}

function mediaRoute(req, res, url, journal) {
  const match = /^\/media\/([a-z-]+)\.wav$/.exec(url.pathname);
  if (!match) return false;
  const recording = match[1];
  const body = audioResource(recording);
  if (!body) {
    missing(res);
    return true;
  }
  const profileId = url.searchParams.get('line');
  const profile = Object.hasOwn(profiles, profileId) ? profileId : 'direct';
  const session = url.searchParams.get('session') || 'standalone';
  const use = url.searchParams.get('use') || 'native';
  serveAudio(req, res, { body, recording, profile, session, use }, journal);
  return true;
}

function trackRoute(req, res, url) {
  const match = /^\/tracks\/([a-z-]+)\/([a-z]+)\.(json|vtt)$/.exec(url.pathname);
  if (!match) return false;
  const result = trackResource(match[1], match[2], match[3]);
  if (!result) missing(res);
  else {
    setTimeout(() => {
      if (!res.destroyed) reply(res, 200, result.type, result.body, req.method === 'HEAD');
    }, result.delay);
  }
  return true;
}

async function staticRoute(req, res, pathname, root) {
  const allowed = pathname === '/' || pathname === '/app.css' || /^\/src\/[a-z/-]+\.mjs$/.test(pathname);
  if (!allowed || pathname.startsWith('/src/server/')) return missing(res);
  const target = resolve(root, pathname === '/' ? 'index.html' : pathname.slice(1));
  if (!target.startsWith(root + sep)) return missing(res);
  try {
    const data = await readFile(target);
    reply(res, 200, types[extname(target)], data, req.method === 'HEAD');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    missing(res);
  }
}

export function createArchiveServer({ siteRoot = SOURCE, host = '127.0.0.1' } = {}) {
  const root = resolve(siteRoot);
  const journal = new TransferJournal();
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        reply(res, 405, 'text/plain; charset=utf-8', '该入口仅供读取。');
        return;
      }
      const url = new URL(req.url, `http://${host}`);
      if (url.pathname === '/api/catalog') return json(res, readCatalog());
      if (url.pathname === '/api/transfers') return json(res, journal.read(url.searchParams.get('session')));
      if (mediaRoute(req, res, url, journal)) return;
      if (trackRoute(req, res, url)) return;
      await staticRoute(req, res, url.pathname, root);
    } catch (error) {
      if (res.headersSent) res.destroy(error);
      else reply(res, 500, 'text/plain; charset=utf-8', '读取档案失败。');
      console.error(error);
    }
  });
  return server;
}
