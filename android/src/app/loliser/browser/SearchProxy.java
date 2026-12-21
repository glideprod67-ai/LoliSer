package app.loliser.browser;

import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Сетевой слой LoliSer: поиск по разрешённым хостам и читалка публичных HTTPS-страниц. */
final class SearchProxy {
    private static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
    private static final String RU = "ru-RU,ru;q=0.9,en;q=0.8";
    private static final int MAX_BODY = 3 * 1024 * 1024;
    private static final int SEARCH_TIMEOUT_MS = 12000;
    private static final int PAGE_TIMEOUT_MS = 14000;
    private static final int MAX_REDIRECTS = 4;
    private static final String[][] ALLOW = {
        {"html.duckduckgo.com", "/html/"},
        {"duckduckgo.com", "/"},
        {"search.seznam.cz", "/"},
        {"suggestqueries.google.com", "/complete/search"},
        {"api.openverse.org", "/v1/images"},
        {"api.duckduckgo.com", "/"}
    };

    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private final Handler ui = new Handler(Looper.getMainLooper());

    void shutdown() { pool.shutdownNow(); }

    void fetch(final WebView web, final String rawUrl, final String id) {
        final boolean page = id != null && id.startsWith("p");
        if (rawUrl == null || rawUrl.length() > 4096) {
            deliver(web, id, 403, "", "Некорректный адрес");
            return;
        }
        final URL url;
        try {
            url = new URL(rawUrl);
        } catch (Exception e) {
            deliver(web, id, 403, "", "Некорректный адрес");
            return;
        }
        String proto = url.getProtocol() == null ? "" : url.getProtocol().toLowerCase(Locale.US);
        String rawHost = url.getHost();
        if (!"https".equals(proto) || rawHost == null || rawHost.length() == 0) {
            deliver(web, id, 403, "", "Разрешён только HTTPS");
            return;
        }
        if (url.getUserInfo() != null || (url.getPort() != -1 && url.getPort() != 443)) {
            deliver(web, id, 403, "", "Адрес не разрешён");
            return;
        }
        final String host = normalizeHost(rawHost);
        if (page) {
            String herr = basicHostCheck(host);
            if (herr != null) {
                deliver(web, id, 403, "", herr);
                return;
            }
        } else {
            String path = url.getPath() == null ? "" : url.getPath();
            boolean allowed = false;
            for (String[] rule : ALLOW) {
                if (rule[0].equals(host) && path.startsWith(rule[1])) { allowed = true; break; }
            }
            if (!allowed) {
                deliver(web, id, 403, "", "Хост не разрешён");
                return;
            }
        }
        pool.execute(new Runnable() {
            @Override public void run() {
                if (page) doPage(web, url, id);
                else doSearch(web, url, id);
            }
        });
    }

    private static String normalizeHost(String raw) {
        if (raw == null) return "";
        String h = raw.toLowerCase(Locale.US).trim();
        if (h.startsWith("[")) {
            int end = h.indexOf(']');
            if (end > 0) h = h.substring(1, end);
        }
        while (h.endsWith(".")) h = h.substring(0, h.length() - 1);
        return h;
    }

    private static String basicHostCheck(String h) {
        if (h == null || h.length() == 0 || h.equals("localhost") || h.endsWith(".localhost")
                || h.endsWith(".local") || h.endsWith(".internal")) {
            return "Адрес не разрешён";
        }
        if (h.indexOf('.') < 0 && h.indexOf(':') < 0) return "Адрес не разрешён";
        return null;
    }

    private static String verifyPublicHost(String rawHost) {
        String h = normalizeHost(rawHost);
        String err = basicHostCheck(h);
        if (err != null) return err;
        InetAddress[] addrs;
        try {
            addrs = InetAddress.getAllByName(h);
        } catch (Exception e) {
            return "Не удалось найти сайт";
        }
        if (addrs == null || addrs.length == 0) return "Не удалось найти сайт";
        for (InetAddress a : addrs) {
            if (!isPublicAddress(a)) return "Адрес не разрешён";
        }
        return null;
    }

    private static boolean isPublicAddress(InetAddress a) {
        if (a == null) return false;
        if (a.isAnyLocalAddress() || a.isLoopbackAddress() || a.isLinkLocalAddress()
                || a.isSiteLocalAddress() || a.isMulticastAddress()) return false;
        byte[] b = a.getAddress();
        if (b == null) return false;
        if (b.length == 4) return isPublicV4(b, 0);
        if (b.length != 16) return false;
        boolean mapped = true;
        for (int i = 0; i < 10; i++) { if (b[i] != 0) { mapped = false; break; } }
        if (mapped && (b[10] & 0xff) == 0xff && (b[11] & 0xff) == 0xff) return isPublicV4(b, 12);
        int b0 = b[0] & 0xff, b1 = b[1] & 0xff, b2 = b[2] & 0xff, b3 = b[3] & 0xff;
        if (b0 == 0 || b0 == 0xff) return false;
        if ((b0 & 0xfe) == 0xfc) return false;
        if (b0 == 0xfe && (b1 & 0xc0) == 0x80) return false;
        if (b0 == 0x20 && b1 == 0x01 && b2 == 0x0d && b3 == 0xb8) return false;
        if (b0 == 0x00 && b1 == 0x64 && b2 == 0xff && b3 == 0x9b) return isPublicV4(b, 12);
        return true;
    }

    private static boolean isPublicV4(byte[] b, int o) {
        int b0 = b[o] & 0xff, b1 = b[o + 1] & 0xff, b2 = b[o + 2] & 0xff;
        if (b0 == 0 || b0 == 10 || b0 == 127) return false;
        if (b0 == 100 && b1 >= 64 && b1 <= 127) return false;
        if (b0 == 169 && b1 == 254) return false;
        if (b0 == 172 && b1 >= 16 && b1 <= 31) return false;
        if (b0 == 192 && b1 == 168) return false;
        if (b0 == 192 && b1 == 0 && (b2 == 0 || b2 == 2)) return false;
        if (b0 == 198 && (b1 == 18 || b1 == 19)) return false;
        if (b0 == 198 && b1 == 51 && b2 == 100) return false;
        if (b0 == 203 && b1 == 0 && b2 == 113) return false;
        if (b0 >= 224) return false;
        return true;
    }

    private static boolean isHttpsUrl(URL u) {
        if (u == null) return false;
        String proto = u.getProtocol() == null ? "" : u.getProtocol().toLowerCase(Locale.US);
        if (!"https".equals(proto)) return false;
        if (u.getHost() == null || u.getHost().length() == 0) return false;
        if (u.getUserInfo() != null) return false;
        int port = u.getPort();
        return port == -1 || port == 443;
    }

    private void doSearch(WebView web, URL url, String id) {
        HttpURLConnection c = null;
        int status = 0;
        String body = "", error = "";
        try {
            c = (HttpURLConnection) url.openConnection();
            c.setConnectTimeout(SEARCH_TIMEOUT_MS);
            c.setReadTimeout(SEARCH_TIMEOUT_MS);
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setRequestMethod("GET");
            applySearchHeaders(c, normalizeHost(url.getHost()));
            status = c.getResponseCode();
            InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
            byte[] bytes = readAll(in);
            if (bytes == null) {
                status = 502;
                error = "Ответ слишком большой";
            } else {
                body = new String(bytes, charsetOf(c.getContentType()));
                if (status < 200 || status >= 300) { error = "HTTP " + status; body = ""; }
            }
        } catch (Exception e) {
            status = 0;
            body = "";
            error = "Нет соединения: " + shortMsg(e);
        } finally {
            if (c != null) {
                try { c.disconnect(); } catch (Exception ignored) {}
            }
        }
        deliver(web, id, status, body, error);
    }

    private void doPage(WebView web, URL start, String id) {
        URL cur = start;
        int status = 0;
        String body = "", error = "";
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            String herr = verifyPublicHost(cur.getHost());
            if (herr != null) { status = 403; body = ""; error = herr; break; }
            HttpURLConnection c = null;
            boolean redirected = false;
            try {
                c = (HttpURLConnection) cur.openConnection();
                c.setConnectTimeout(PAGE_TIMEOUT_MS);
                c.setReadTimeout(PAGE_TIMEOUT_MS);
                c.setInstanceFollowRedirects(false);
                c.setUseCaches(false);
                c.setRequestMethod("GET");
                applyPageHeaders(c);
                status = c.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String loc = c.getHeaderField("Location");
                    if (loc == null || loc.length() == 0) { error = "HTTP " + status; body = ""; break; }
                    URL next;
                    try { next = new URL(cur, loc); } catch (Exception e) { status = 0; error = "Некорректный редирект"; body = ""; break; }
                    if (!isHttpsUrl(next)) { status = 403; error = "Разрешён только HTTPS"; body = ""; break; }
                    if (hop == MAX_REDIRECTS) { status = 0; error = "Слишком много перенаправлений"; body = ""; break; }
                    cur = next;
                    redirected = true;
                } else if (status < 200 || status >= 300) {
                    body = "";
                    error = "HTTP " + status;
                    break;
                } else {
                    String ct = c.getContentType();
                    if (!isPageType(ct)) { body = ""; error = "Это не веб-страница"; break; }
                    InputStream in = c.getInputStream();
                    byte[] bytes = readAll(in);
                    if (bytes == null) { status = 502; body = ""; error = "Ответ слишком большой"; break; }
                    body = new String(bytes, charsetOf(ct));
                    error = "";
                    break;
                }
            } catch (Exception e) {
                status = 0;
                body = "";
                error = "Нет соединения: " + shortMsg(e);
                break;
            } finally {
                if (c != null) {
                    try { c.disconnect(); } catch (Exception ignored) {}
                }
            }
            if (!redirected) break;
        }
        deliver(web, id, status, body, error);
    }

    private static boolean isPageType(String ct) {
        if (ct == null) return true;
        String low = ct.toLowerCase(Locale.US);
        int semi = low.indexOf(';');
        if (semi >= 0) low = low.substring(0, semi);
        low = low.trim();
        if (low.length() == 0) return true;
        return low.startsWith("text/") || low.equals("application/xhtml+xml")
                || low.equals("application/xml") || low.equals("application/json");
    }

    private static void applyPageHeaders(HttpURLConnection c) {
        c.setRequestProperty("User-Agent", UA);
        c.setRequestProperty("Accept-Language", RU);
        c.setRequestProperty("Accept-Encoding", "identity");
        c.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5");
    }

    private static void applySearchHeaders(HttpURLConnection c, String host) {
        c.setRequestProperty("User-Agent", UA);
        c.setRequestProperty("Accept-Language", RU);
        c.setRequestProperty("Accept-Encoding", "identity");
        c.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
        if (host.equals("html.duckduckgo.com") || host.equals("duckduckgo.com")) {
            c.setRequestProperty("Referer", "https://duckduckgo.com/");
            c.setRequestProperty("Origin", "https://duckduckgo.com");
        } else if (host.equals("suggestqueries.google.com") || host.equals("api.openverse.org") || host.equals("api.duckduckgo.com")) {
            c.setRequestProperty("Accept", "application/json, text/plain, */*");
        }
    }

    private static byte[] readAll(InputStream in) throws Exception {
        if (in == null) return new byte[0];
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n, total = 0;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAX_BODY) return null;
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        } finally {
            try { in.close(); } catch (Exception ignored) {}
        }
    }

    private static Charset charsetOf(String ct) {
        try {
            if (ct != null) {
                String low = ct.toLowerCase(Locale.US);
                int i = low.indexOf("charset=");
                if (i >= 0) {
                    String cs = ct.substring(i + 8).trim();
                    int semi = cs.indexOf(';');
                    if (semi >= 0) cs = cs.substring(0, semi);
                    cs = cs.replace("\"", "").trim();
                    if (cs.length() > 0) return Charset.forName(cs);
                }
            }
        } catch (Exception ignored) {}
        return StandardCharsets.UTF_8;
    }

    private static String shortMsg(Exception e) {
        String m = e.getMessage();
        if (m == null || m.length() == 0) m = e.getClass().getSimpleName();
        return m.length() > 100 ? m.substring(0, 100) : m;
    }

    private void deliver(final WebView web, final String id, final int status, final String body, final String error) {
        final String js = "window.LS_SEARCH&&LS_SEARCH._native(" + JSONObject.quote(id) + "," + status + "," +
                JSONObject.quote(body) + "," + JSONObject.quote(error) + ")";
        ui.post(new Runnable() {
            @Override public void run() {
                if (web == null) return;
                try { web.evaluateJavascript(js, null); } catch (Exception ignored) {}
            }
        });
    }
}
