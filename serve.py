#!/usr/bin/env python3
"""Небольшой локальный сервер для LoliSer.

Отдаёт файлы проекта и прокси:
  /api/fetch   — только поисковые хосты из ALLOW
  /api/page    — публичные HTTPS-страницы для читалки (SSRF-фильтр)
  /api/ai      — необязательный локальный ИИ-движок (LOLISER_AI_CMD)
  /api/ai/status — готов ли движок
Запуск: python3 serve.py [порт]
"""
import http.client
import ipaddress
import json
import os
import shlex
import shutil
import socket
import ssl
import subprocess
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlsplit

UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/126.0 Safari/537.36')
RU = 'ru-RU,ru;q=0.9,en;q=0.8'
MAX_BODY = 3 * 1024 * 1024
TIMEOUT = 14
MAX_REDIRECTS = 4
AI_TIMEOUT = 25
AI_MAX_OUT = 8000

ALLOW = {
    'html.duckduckgo.com': ('/html/',),
    'duckduckgo.com': ('/', '/i.js', '/v.js', '/ac/'),
    'search.seznam.cz': ('/',),
    'suggestqueries.google.com': ('/complete/search',),
    'api.openverse.org': ('/v1/images',),
    'api.duckduckgo.com': ('/',),
}


def headers_for(host):
    h = {
        'User-Agent': UA,
        'Accept-Language': RU,
        'Accept-Encoding': 'identity',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    }
    if host in ('html.duckduckgo.com', 'duckduckgo.com'):
        h['Referer'] = 'https://duckduckgo.com/'
        h['Origin'] = 'https://duckduckgo.com'
    elif host in ('suggestqueries.google.com', 'api.openverse.org', 'api.duckduckgo.com'):
        h['Accept'] = 'application/json, text/plain, */*'
    return h


def _ip_is_public(ip):
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast
            or ip.is_reserved or ip.is_unspecified):
        return False
    return bool(ip.is_global)


def check_page_host(host):
    h = host.lower().rstrip('.')
    if not h or h == 'localhost' or h.endswith('.localhost') or h.endswith('.local') or h.endswith('.internal'):
        return 'Адрес не разрешён'
    if '.' not in h and ':' not in h:
        return 'Адрес не разрешён'
    try:
        infos = socket.getaddrinfo(h, 443, type=socket.SOCK_STREAM)
    except Exception:
        return 'Не удалось найти сайт'
    if not infos:
        return 'Не удалось найти сайт'
    for info in infos:
        try:
            ip = ipaddress.ip_address(info[4][0].split('%')[0])
        except ValueError:
            return 'Адрес не разрешён'
        if not _ip_is_public(ip):
            return 'Адрес не разрешён'
    return None


def check_url(raw, page=False):
    if not raw or len(raw) > 4096:
        return None, 'Некорректный адрес'
    try:
        u = urlsplit(raw)
        port = u.port
    except ValueError:
        return None, 'Некорректный адрес'
    if u.scheme != 'https' or not u.hostname:
        return None, 'Разрешён только HTTPS'
    if u.username or u.password or port not in (None, 443):
        return None, 'Адрес не разрешён'
    host = u.hostname.lower()
    if page:
        err = check_page_host(host)
        if err:
            return None, err
    else:
        prefixes = ALLOW.get(host)
        if not prefixes or not any(u.path.startswith(p) for p in prefixes):
            return None, 'Хост не разрешён'
    target = u.path or '/'
    if u.query:
        target += '?' + u.query
    return (host, target), None


def fetch_upstream(url):
    checked, err = check_url(url, page=False)
    if err:
        return {'ok': False, 'status': 403, 'body': '', 'url': url, 'error': err}
    host, target = checked
    conn = None
    try:
        conn = http.client.HTTPSConnection(host, 443, timeout=TIMEOUT,
                                           context=ssl.create_default_context())
        conn.request('GET', target, headers=headers_for(host))
        resp = conn.getresponse()
        body = resp.read(MAX_BODY + 1)
        if len(body) > MAX_BODY:
            return {'ok': False, 'status': 502, 'body': '', 'url': url,
                    'error': 'Ответ слишком большой'}
        charset = resp.headers.get_content_charset() or 'utf-8'
        try:
            text = body.decode(charset, 'replace')
        except LookupError:
            text = body.decode('utf-8', 'replace')
        status = resp.status
        ok = 200 <= status < 300
        out = {'ok': ok, 'status': status, 'body': text if ok else '', 'url': url}
        if not ok:
            out['error'] = 'HTTP ' + str(status)
        return out
    except socket.timeout:
        return {'ok': False, 'status': 0, 'body': '', 'url': url, 'error': 'timeout'}
    except Exception:
        return {'ok': False, 'status': 0, 'body': '', 'url': url, 'error': 'network'}
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass


def fetch_page(url):
    cur = url
    for _ in range(MAX_REDIRECTS + 1):
        checked, err = check_url(cur, page=True)
        if err:
            return {'ok': False, 'status': 403, 'body': '', 'url': cur, 'error': err}
        host, target = checked
        conn = None
        try:
            conn = http.client.HTTPSConnection(host, 443, timeout=TIMEOUT,
                                               context=ssl.create_default_context())
            hdrs = {
                'User-Agent': UA,
                'Accept-Language': RU,
                'Accept-Encoding': 'identity',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5',
            }
            conn.request('GET', target, headers=hdrs)
            resp = conn.getresponse()
            status = resp.status
            if status in (301, 302, 303, 307, 308):
                loc = resp.getheader('Location') or ''
                if not loc:
                    return {'ok': False, 'status': status, 'body': '', 'url': cur, 'error': 'HTTP ' + str(status)}
                cur = urljoin(cur, loc)
                continue
            if not (200 <= status < 300):
                return {'ok': False, 'status': status, 'body': '', 'url': cur, 'error': 'HTTP ' + str(status)}
            ctype = (resp.getheader('Content-Type') or '').split(';')[0].strip().lower()
            allowed = ctype.startswith('text/') or ctype in ('application/xhtml+xml', 'application/xml', 'application/json')
            if ctype and not allowed:
                return {'ok': False, 'status': status, 'body': '', 'url': cur, 'error': 'Это не веб-страница'}
            body = resp.read(MAX_BODY + 1)
            if len(body) > MAX_BODY:
                body = body[:MAX_BODY]
            charset = resp.headers.get_content_charset() or 'utf-8'
            try:
                text = body.decode(charset, 'replace')
            except LookupError:
                text = body.decode('utf-8', 'replace')
            return {'ok': True, 'status': status, 'body': text, 'url': cur}
        except socket.timeout:
            return {'ok': False, 'status': 0, 'body': '', 'url': cur, 'error': 'timeout'}
        except Exception:
            return {'ok': False, 'status': 0, 'body': '', 'url': cur, 'error': 'network'}
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
    return {'ok': False, 'status': 0, 'body': '', 'url': cur, 'error': 'Слишком много перенаправлений'}


def ai_command():
    raw = (os.environ.get('LOLISER_AI_CMD') or '').strip()
    if not raw:
        return None
    try:
        argv = shlex.split(raw)
    except ValueError:
        return None
    if not argv:
        return None
    cmd = argv[0]
    if not (os.path.isfile(cmd) or shutil.which(cmd)):
        return None
    return argv


def ai_status():
    argv = ai_command()
    engine = bool(argv)
    return {'engine': engine, 'label': 'ИИ готов' if engine else 'ИИ готовится'}


def ask_ai(question):
    argv = ai_command()
    if not argv:
        return {'ok': False, 'text': '', 'error': 'engine'}
    q = str(question or '').strip()[:2000]
    if not q:
        return {'ok': False, 'text': '', 'error': 'empty'}
    args = [a.replace('{q}', q) for a in argv]
    if not any('{q}' in a for a in argv):
        args = argv + [q]
    try:
        proc = subprocess.run(
            args,
            input=(q + '\n').encode('utf-8'),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=AI_TIMEOUT,
            cwd=str(Path(__file__).resolve().parent),
        )
    except subprocess.TimeoutExpired:
        return {'ok': False, 'text': '', 'error': 'timeout'}
    except Exception:
        return {'ok': False, 'text': '', 'error': 'run'}
    if proc.returncode != 0:
        return {'ok': False, 'text': '', 'error': 'exit'}
    text = proc.stdout.decode('utf-8', 'replace').strip()
    if not text:
        return {'ok': False, 'text': '', 'error': 'empty'}
    return {'ok': True, 'text': text[:AI_MAX_OUT]}


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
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
    }

    def log_message(self, fmt, *args):
        if (self.path or '').startswith('/api/'):
            return
        super().log_message(fmt, *args)

    def end_headers(self):
        if (self.path or '').startswith('/api/'):
            self.send_header('Cache-Control', 'no-store')
        else:
            self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def send_json(self, obj):
        data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except Exception:
            pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/fetch':
            qs = parse_qs(urlsplit(self.path).query)
            self.send_json(fetch_upstream((qs.get('url') or [''])[0]))
            return
        if path == '/api/page':
            qs = parse_qs(urlsplit(self.path).query)
            self.send_json(fetch_page((qs.get('url') or [''])[0]))
            return
        if path == '/api/ai/status':
            self.send_json(ai_status())
            return
        if path == '/api/ai':
            qs = parse_qs(urlsplit(self.path).query)
            self.send_json(ask_ai((qs.get('q') or [''])[0]))
            return
        super().do_GET()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    root = Path(__file__).resolve().parent
    handler = partial(Handler, directory=str(root))
    try:
        server = ThreadingHTTPServer(('0.0.0.0', port), handler)
    except OSError as exc:
        print('Не удалось запустить сервер на порту %d: %s' % (port, exc))
        sys.exit(1)

    print('LoliSer: http://localhost:%d/' % port)
    print('Быстрый вход: http://localhost:%d/?skipintro=1' % port)
    print('Поиск: /api/fetch?url=<https-адрес> (разрешённые хосты)')
    print('Читалка: /api/page?url=<https-адрес> (публичные сайты)')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nСервер остановлен.')
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
