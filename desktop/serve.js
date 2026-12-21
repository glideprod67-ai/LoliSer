/* LoliSer — обработчик запросов loliser://: статика интерфейса + API прокси */
'use strict';

const fs = require('fs');
const path = require('path');
const proxy = require('./proxy.js');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function json(obj) {
  return new Response(JSON.stringify(obj), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function handleRequest(request, rootDir) {
  let url;
  try { url = new URL(request.url); } catch (e) { return new Response('Bad request', { status: 400 }); }
  const pathname = url.pathname || '/';

  if (pathname === '/api/fetch') return json(await proxy.fetchUpstream(url.searchParams.get('url') || ''));
  if (pathname === '/api/page') return json(await proxy.fetchPage(url.searchParams.get('url') || ''));
  if (pathname === '/api/ai/status') return json(proxy.aiStatus());
  if (pathname === '/api/ai') return json(await proxy.askAi(url.searchParams.get('q') || ''));
  if (pathname.startsWith('/api/')) return json({ ok: false, status: 404, body: '', url: '', error: 'not found' });

  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch (e) { return new Response('Bad request', { status: 400 }); }
  let rel = decoded === '/' ? '/index.html' : decoded;
  if (rel.includes('\0')) return new Response('Bad request', { status: 400 });

  const root = path.resolve(rootDir);
  const file = path.resolve(root, '.' + rel);
  if (file !== root && !file.startsWith(root + path.sep)) return new Response('Not found', { status: 404 });

  try {
    const st = await fs.promises.stat(file);
    if (!st.isFile()) return new Response('Not found', { status: 404 });
    const data = await fs.promises.readFile(file);
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (e) {
    return new Response('Not found', { status: 404 });
  }
}

module.exports = { handleRequest, MIME };
