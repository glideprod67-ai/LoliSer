/* LoliSer — прокси для поиска, страниц и ИИ (порт serve.py на Node.js) */
'use strict';

const https = require('https');
const dns = require('dns').promises;
const net = require('net');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const RU = 'ru-RU,ru;q=0.9,en;q=0.8';
const MAX_BODY = 3 * 1024 * 1024;
const TIMEOUT = 14000;
const MAX_REDIRECTS = 4;
const AI_TIMEOUT = 25000;
const AI_MAX_OUT = 8000;

const ALLOW = {
  'html.duckduckgo.com': ['/html/'],
  'duckduckgo.com': ['/', '/i.js', '/v.js', '/ac/'],
  'search.seznam.cz': ['/'],
  'suggestqueries.google.com': ['/complete/search'],
  'api.openverse.org': ['/v1/images'],
  'api.duckduckgo.com': ['/'],
};

function headersFor(host) {
  const h = {
    'User-Agent': UA,
    'Accept-Language': RU,
    'Accept-Encoding': 'identity',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  };
  if (host === 'html.duckduckgo.com' || host === 'duckduckgo.com') {
    h.Referer = 'https://duckduckgo.com/';
    h.Origin = 'https://duckduckgo.com';
  } else if (host === 'suggestqueries.google.com' || host === 'api.openverse.org' || host === 'api.duckduckgo.com') {
    h.Accept = 'application/json, text/plain, */*';
  }
  return h;
}

function expandIPv6(raw) {
  let s = String(raw || '').toLowerCase().replace(/^\[|\]$/g, '');
  const zone = s.indexOf('%');
  if (zone >= 0) s = s.slice(0, zone);
  const lastColon = s.lastIndexOf(':');
  const tail = s.slice(lastColon + 1);
  if (tail.includes('.')) {
    if (!net.isIPv4(tail)) return null;
    const p = tail.split('.').map(Number);
    s = s.slice(0, lastColon + 1) + ((p[0] << 8) | p[1]).toString(16) + ':' + ((p[2] << 8) | p[3]).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  let left = halves[0] ? halves[0].split(':') : [];
  let right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2) {
    const fill = 8 - left.length - right.length;
    if (fill < 1) return null;
    left = left.concat(new Array(fill).fill('0'), right);
  }
  if (left.length !== 8) return null;
  const nums = left.map((x) => parseInt(x, 16));
  if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 0xffff)) return null;
  return nums;
}

function isPublicIp(rawIp) {
  const ip = String(rawIp || '').replace(/^\[|\]$/g, '').split('%')[0];
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    const a = p[0], b = p[1], c = p[2];
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a === 198 && b === 51 && c === 100) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    if (a >= 224) return false;
    return true;
  }
  if (net.isIPv6(ip)) {
    const parts = expandIPv6(ip);
    if (!parts) return false;
    const first = parts[0];
    if (parts.every((x) => x === 0)) return false;
    if (parts.slice(0, 7).every((x) => x === 0) && parts[7] === 1) return false;
    if ((first & 0xfe00) === 0xfc00) return false;
    if ((first & 0xffc0) === 0xfe80) return false;
    if ((first & 0xff00) === 0xff00) return false;
    if (first === 0x2001 && parts[1] === 0x0db8) return false;
    if (parts.slice(0, 5).every((x) => x === 0) && parts[5] === 0xffff) {
      const v4 = ((parts[6] >> 8) & 255) + '.' + (parts[6] & 255) + '.' + ((parts[7] >> 8) & 255) + '.' + (parts[7] & 255);
      return isPublicIp(v4);
    }
    return true;
  }
  return false;
}

async function checkPageHost(rawHost) {
  const h = String(rawHost || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return 'Адрес не разрешён';
  if (!h.includes('.') && !h.includes(':')) return 'Адрес не разрешён';
  if (net.isIP(h)) return isPublicIp(h) ? null : 'Адрес не разрешён';
  let infos;
  try { infos = await dns.lookup(h, { all: true, verbatim: true }); } catch (e) { return 'Не удалось найти сайт'; }
  if (!infos || !infos.length) return 'Не удалось найти сайт';
  for (const info of infos) if (!isPublicIp(info.address)) return 'Адрес не разрешён';
  return null;
}

async function checkUrl(raw, page) {
  if (!raw || typeof raw !== 'string' || raw.length > 4096) return { error: 'Некорректный адрес' };
  let u;
  try { u = new URL(raw); } catch (e) { return { error: 'Некорректный адрес' }; }
  if (u.protocol !== 'https:' || !u.hostname) return { error: 'Разрешён только HTTPS' };
  if (u.username || u.password || (u.port && u.port !== '443')) return { error: 'Адрес не разрешён' };
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (page) {
    const err = await checkPageHost(host);
    if (err) return { error: err };
  } else {
    const prefixes = ALLOW[host];
    if (!prefixes || !prefixes.some((p) => u.pathname.startsWith(p))) return { error: 'Хост не разрешён' };
  }
  return { host, target: (u.pathname || '/') + (u.search || '') };
}

function httpGet(host, target, headers, maxBytes, truncate) {
  return new Promise((resolve) => {
    let settled = false, timedOut = false, size = 0;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    let req;
    try {
      req = https.request({
        host, port: 443, path: target, method: 'GET', headers, timeout: TIMEOUT,
        servername: net.isIP(host) ? undefined : host,
      }, (res) => {
        const chunks = [];
        let tooBig = false;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > maxBytes) {
            tooBig = true;
            if (truncate) { chunks.push(chunk); req.destroy(); done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).subarray(0, maxBytes) }); }
            else { req.destroy(); done({ error: 'too_big' }); }
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => { if (!tooBig) done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
        res.on('error', () => { if (!tooBig) done({ error: 'network' }); });
      });
    } catch (e) { return done({ error: 'network' }); }
    req.on('timeout', () => { timedOut = true; req.destroy(); done({ error: 'timeout' }); });
    req.on('error', () => { done({ error: timedOut ? 'timeout' : (settled ? 'ignored' : 'network') }); });
    req.end();
  });
}

function decodeBody(buf, contentType) {
  let charset = 'utf-8';
  const m = /charset\s*=\s*"?([^\s;"]+)/i.exec(String(contentType || ''));
  if (m) charset = m[1];
  try { return new TextDecoder(charset).decode(buf); } catch (e) {
    try { return new TextDecoder('utf-8').decode(buf); } catch (e2) { return buf.toString('utf8'); }
  }
}

async function fetchUpstream(url) {
  const c = await checkUrl(url, false);
  if (c.error) return { ok: false, status: 403, body: '', url, error: c.error };
  const r = await httpGet(c.host, c.target, headersFor(c.host), MAX_BODY + 1, false);
  if (r.error === 'timeout') return { ok: false, status: 0, body: '', url, error: 'timeout' };
  if (r.error === 'too_big') return { ok: false, status: 502, body: '', url, error: 'Ответ слишком большой' };
  if (r.error) return { ok: false, status: 0, body: '', url, error: 'network' };
  const status = r.status;
  const ok = status >= 200 && status < 300;
  const out = { ok, status, body: ok ? decodeBody(r.body, r.headers['content-type']) : '', url };
  if (!ok) out.error = 'HTTP ' + status;
  return out;
}

async function fetchPage(url) {
  let cur = url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const c = await checkUrl(cur, true);
    if (c.error) return { ok: false, status: 403, body: '', url: cur, error: c.error };
    const headers = {
      'User-Agent': UA, 'Accept-Language': RU, 'Accept-Encoding': 'identity',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5',
    };
    const r = await httpGet(c.host, c.target, headers, MAX_BODY, true);
    if (r.error === 'timeout') return { ok: false, status: 0, body: '', url: cur, error: 'timeout' };
    if (r.error) return { ok: false, status: 0, body: '', url: cur, error: 'network' };
    const status = r.status;
    if (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) {
      const loc = r.headers.location || '';
      if (!loc) return { ok: false, status, body: '', url: cur, error: 'HTTP ' + status };
      try { cur = new URL(loc, cur).href; } catch (e) { return { ok: false, status, body: '', url: cur, error: 'Адрес не разрешён' }; }
      continue;
    }
    if (!(status >= 200 && status < 300)) return { ok: false, status, body: '', url: cur, error: 'HTTP ' + status };
    const ctype = String(r.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const allowed = ctype.startsWith('text/') || ctype === 'application/xhtml+xml' || ctype === 'application/xml' || ctype === 'application/json';
    if (ctype && !allowed) return { ok: false, status, body: '', url: cur, error: 'Это не веб-страница' };
    return { ok: true, status, body: decodeBody(r.body, r.headers['content-type']), url: cur };
  }
  return { ok: false, status: 0, body: '', url: cur, error: 'Слишком много перенаправлений' };
}

/* ---------- ИИ-ДВИЖОК (необязательный LOLISER_AI_CMD) ---------- */
function splitArgs(raw) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(raw))) out.push(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]);
  return out;
}

function isExecutable(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return false;
    if (process.platform !== 'win32') fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch (e) { return false; }
}

function commandExists(cmd) {
  if (!cmd) return false;
  if (cmd.includes('/') || cmd.includes('\\') || /^[a-zA-Z]:/.test(cmd)) return isExecutable(cmd);
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32'
    ? String(process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)
    : [''];
  for (const d of dirs) {
    for (const ext of exts) {
      const cand = path.join(d, cmd + (process.platform === 'win32' && !cmd.toLowerCase().endsWith(ext.toLowerCase()) ? ext : ''));
      if (isExecutable(cand)) return true;
    }
  }
  return false;
}

function aiCommand() {
  const raw = String(process.env.LOLISER_AI_CMD || '').trim();
  if (!raw) return null;
  const argv = splitArgs(raw);
  if (!argv.length || !commandExists(argv[0])) return null;
  return argv;
}

function aiStatus() {
  const engine = !!aiCommand();
  return { engine, label: engine ? 'ИИ готов' : 'ИИ готовится' };
}

function findInPath(cmd) {
  if (cmd.includes('/') || cmd.includes('\\') || /^[a-zA-Z]:/.test(cmd)) return cmd;
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32'
    ? String(process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)
    : [''];
  for (const d of dirs) {
    for (const ext of exts) {
      const cand = path.join(d, cmd + (process.platform === 'win32' && !cmd.toLowerCase().endsWith(ext.toLowerCase()) ? ext : ''));
      if (isExecutable(cand)) return cand;
    }
  }
  return cmd;
}

function askAi(question) {
  const argv = aiCommand();
  if (!argv) return Promise.resolve({ ok: false, text: '', error: 'engine' });
  const q = String(question == null ? '' : question).trim().slice(0, 2000);
  if (!q) return Promise.resolve({ ok: false, text: '', error: 'empty' });
  const hasQ = argv.some((a) => a.includes('{q}'));
  const args = hasQ ? argv.slice(1).map((a) => a.replace(/\{q\}/g, q)) : argv.slice(1).concat(q);
  return new Promise((resolve) => {
    let out = '', errOut = '', finished = false, timedOut = false;
    const done = (res) => { if (!finished) { finished = true; clearTimeout(timer); resolve(res); } };
    let child;
    try {
      child = spawn(findInPath(argv[0]), args, {
        cwd: path.join(__dirname, '..'),
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (e) { return resolve({ ok: false, text: '', error: 'run' }); }
    const timer = setTimeout(() => { timedOut = true; try { child.kill(); } catch (e) {} done({ ok: false, text: '', error: 'timeout' }); }, AI_TIMEOUT);
    child.stdout.on('data', (d) => { if (out.length < AI_MAX_OUT * 4) out += d.toString('utf8'); });
    child.stderr.on('data', (d) => { if (errOut.length < 8192) errOut += d.toString('utf8'); });
    child.on('error', () => done({ ok: false, text: '', error: 'run' }));
    child.on('close', (code) => {
      if (timedOut) return;
      if (code !== 0) return done({ ok: false, text: '', error: 'exit' });
      const text = out.trim();
      if (!text) return done({ ok: false, text: '', error: 'empty' });
      done({ ok: true, text: text.slice(0, AI_MAX_OUT) });
    });
    try { child.stdin.end(q + '\n'); } catch (e) {}
  });
}

module.exports = {
  ALLOW, UA, isPublicIp, checkUrl, fetchUpstream, fetchPage, aiCommand, aiStatus, askAi,
};
