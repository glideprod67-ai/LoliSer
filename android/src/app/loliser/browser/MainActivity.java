package app.loliser.browser;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.app.role.RoleManager;
import android.content.ActivityNotFoundException;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;

/** Оболочка LoliSer: локальный интерфейс + оригинальные сайты в отдельном WebView. */
public class MainActivity extends Activity {
    private static final int BG = 0xFF090412;
    private static final String START_URL = "file:///android_asset/www/index.html";
    private WebView web;
    private SearchProxy proxy;
    private volatile boolean pageReady = false;

    /* Оригинальный сайт поверх интерфейса LoliSer */
    private LinearLayout siteLayer;
    private WebView siteWeb;
    private TextView siteDomain;
    private ProgressBar siteProgress;
    private ImageButton siteBookmark;

    /* Блокировка рекламы и загрузки */
    private static final int REQ_STORAGE = 41;
    private static final String[] FILE_EXT = {
        "apk", "xapk", "zip", "rar", "7z", "tar", "gz", "pdf", "doc", "docx", "xls", "xlsx",
        "ppt", "pptx", "txt", "csv", "epub", "fb2", "mp3", "m4a", "wav", "flac", "ogg",
        "mp4", "mkv", "avi", "mov", "webm", "exe", "msi", "dmg", "iso", "torrent", "bin", "obb"
    };
    private volatile boolean adBlockOn = true;
    private final AtomicInteger blockedCount = new AtomicInteger(0);
    private String pendingDlUrl, pendingDlDisp, pendingDlMime, pendingDlUa;

    /* Браузер по умолчанию и входящие ссылки */
    private static final int REQ_ROLE = 42;
    private volatile String pendingOpenUrl = null;

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window win = getWindow();
        win.setStatusBarColor(BG);
        win.setNavigationBarColor(BG);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG);
        web = new WebView(this);
        web.setBackgroundColor(BG);
        root.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        buildSiteLayer();
        root.addView(siteLayer, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return openExternal(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return openExternal(Uri.parse(url));
            }
        });
        proxy = new SearchProxy();
        web.addJavascriptInterface(new Bridge(), "LoliSerApp");

        pendingOpenUrl = extractViewUrl(getIntent());
        if (savedInstanceState != null && web.restoreState(savedInstanceState) != null) {
            pageReady = true;
        } else {
            web.loadUrl(START_URL);
        }
        deliverPendingUrl();
    }

    /* ---------- ССЫЛКИ ИЗ ДРУГИХ ПРИЛОЖЕНИЙ ---------- */

    private static String extractViewUrl(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        Uri data = intent.getData();
        if (data == null) return null;
        String s = data.toString();
        if (!s.startsWith("http://") && !s.startsWith("https://")) return null;
        return s.length() > 2000 ? s.substring(0, 2000) : s;
    }

    private void deliverPendingUrl() {
        final String u = pendingOpenUrl;
        if (u == null || !pageReady || web == null) return;
        pendingOpenUrl = null;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (siteLayer != null && siteLayer.getVisibility() == View.VISIBLE) closeSite(true, false);
                try {
                    web.evaluateJavascript("window.LS_ANDROID_OPEN_URL&&window.LS_ANDROID_OPEN_URL(" + JSONObject.quote(u) + ")", null);
                } catch (Exception ignored) {}
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String u = extractViewUrl(intent);
        if (u != null) { pendingOpenUrl = u; deliverPendingUrl(); }
    }

    /* ---------- БРАУЗЕР ПО УМОЛЧАНИЮ ---------- */

    private boolean isDefaultBrowserNative() {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                RoleManager rm = (RoleManager) getSystemService(ROLE_SERVICE);
                return rm != null && rm.isRoleAvailable(RoleManager.ROLE_BROWSER) && rm.isRoleHeld(RoleManager.ROLE_BROWSER);
            }
            Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com"));
            probe.addCategory(Intent.CATEGORY_BROWSABLE);
            ResolveInfo ri = getPackageManager().resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY);
            return ri != null && ri.activityInfo != null && getPackageName().equals(ri.activityInfo.packageName);
        } catch (Exception e) {
            return false;
        }
    }

    private void notifyDefaultState() {
        final boolean on = isDefaultBrowserNative();
        if (web == null) return;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    web.evaluateJavascript("window.LS_ANDROID_DEFAULT_STATE&&window.LS_ANDROID_DEFAULT_STATE(" + (on ? "true" : "false") + ")", null);
                } catch (Exception ignored) {}
            }
        });
    }

    private void requestDefaultBrowser() {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    if (Build.VERSION.SDK_INT >= 29) {
                        RoleManager rm = (RoleManager) getSystemService(ROLE_SERVICE);
                        if (rm != null && rm.isRoleAvailable(RoleManager.ROLE_BROWSER)) {
                            if (rm.isRoleHeld(RoleManager.ROLE_BROWSER)) { notifyDefaultState(); return; }
                            startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_BROWSER), REQ_ROLE);
                            return;
                        }
                    }
                    startActivityForResult(new Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS), REQ_ROLE);
                    return;
                } catch (Exception ignored) {}
                try {
                    startActivityForResult(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + getPackageName())), REQ_ROLE);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Открой настройки Android → Приложения по умолчанию", Toast.LENGTH_LONG).show();
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_ROLE) notifyDefaultState();
    }

    @Override
    protected void onResume() {
        super.onResume();
        notifyDefaultState();
    }

    /* ---------- ОКНО ОРИГИНАЛЬНОГО САЙТА ---------- */

    private ImageButton makeBtn(int iconRes, String desc) {
        ImageButton b = new ImageButton(this);
        b.setImageResource(iconRes);
        b.setBackgroundResource(R.drawable.bg_btn);
        b.setContentDescription(desc);
        b.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        b.setPadding(dp(8), dp(8), dp(8), dp(8));
        return b;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void buildSiteLayer() {
        siteLayer = new LinearLayout(this);
        siteLayer.setOrientation(LinearLayout.VERTICAL);
        siteLayer.setBackgroundColor(BG);
        siteLayer.setVisibility(View.GONE);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundResource(R.drawable.bg_bar);
        bar.setPadding(dp(8), dp(8), dp(8), dp(8));

        ImageButton back = makeBtn(R.drawable.ic_back, "Назад");
        back.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { siteBackAction(); }
        });
        bar.addView(back, new LinearLayout.LayoutParams(dp(40), dp(40)));

        siteDomain = new TextView(this);
        siteDomain.setBackgroundResource(R.drawable.bg_pill);
        siteDomain.setTextColor(0xFFEFE6FF);
        siteDomain.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        siteDomain.setGravity(Gravity.CENTER_VERTICAL);
        siteDomain.setSingleLine(true);
        siteDomain.setEllipsize(TextUtils.TruncateAt.MIDDLE);
        siteDomain.setPadding(dp(14), 0, dp(14), 0);
        siteDomain.setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.ic_lock, 0, 0, 0);
        siteDomain.setCompoundDrawablePadding(dp(8));
        LinearLayout.LayoutParams pillLp = new LinearLayout.LayoutParams(0, dp(38), 1f);
        pillLp.setMargins(dp(8), 0, dp(8), 0);
        bar.addView(siteDomain, pillLp);

        siteBookmark = makeBtn(R.drawable.ic_bookmark, "В закладки");
        siteBookmark.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (web != null) {
                    try { web.evaluateJavascript("window.LS_ANDROID_TOGGLE_BOOKMARK&&window.LS_ANDROID_TOGGLE_BOOKMARK()", null); } catch (Exception ignored) {}
                }
            }
        });
        bar.addView(siteBookmark, new LinearLayout.LayoutParams(dp(40), dp(40)));

        ImageButton reload = makeBtn(R.drawable.ic_refresh, "Обновить");
        reload.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { if (siteWeb != null) siteWeb.reload(); }
        });
        bar.addView(reload, new LinearLayout.LayoutParams(dp(40), dp(40)));

        ImageButton close = makeBtn(R.drawable.ic_close, "Закрыть сайт");
        LinearLayout.LayoutParams closeLp = new LinearLayout.LayoutParams(dp(40), dp(40));
        closeLp.setMargins(dp(6), 0, 0, 0);
        close.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { closeSite(true, true); }
        });
        bar.addView(close, closeLp);
        siteLayer.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        View divider = new View(this);
        divider.setBackgroundColor(0xFF2A1D44);
        siteLayer.addView(divider, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));

        siteProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        siteProgress.setMax(100);
        siteProgress.setProgressTintList(ColorStateList.valueOf(0xFFB45CFF));
        siteProgress.setProgressBackgroundTintList(ColorStateList.valueOf(0x00000000));
        siteLayer.addView(siteProgress, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(2)));

        siteWeb = new WebView(this);
        siteWeb.setBackgroundColor(0xFF0A0614);
        WebSettings ss = siteWeb.getSettings();
        ss.setJavaScriptEnabled(true);
        ss.setDomStorageEnabled(true);
        ss.setDatabaseEnabled(true);
        ss.setLoadWithOverviewMode(true);
        ss.setUseWideViewPort(true);
        ss.setSupportZoom(true);
        ss.setBuiltInZoomControls(true);
        ss.setDisplayZoomControls(false);
        ss.setTextZoom(100);
        ss.setMediaPlaybackRequiresUserGesture(false);
        ss.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        ss.setSupportMultipleWindows(false);
        ss.setJavaScriptCanOpenWindowsAutomatically(true);
        ss.setAllowFileAccess(false);
        ss.setAllowContentAccess(false);
        ss.setGeolocationEnabled(false);
        try {
            String ua = ss.getUserAgentString();
            if (ua != null) ss.setUserAgentString(ua.replace("; wv", ""));
        } catch (Exception ignored) {}
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            cm.setAcceptThirdPartyCookies(siteWeb, true);
        } catch (Exception ignored) {}

        siteWeb.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int newProgress) {
                if (siteProgress == null) return;
                siteProgress.setProgress(newProgress);
                siteProgress.setVisibility(newProgress >= 100 ? View.INVISIBLE : View.VISIBLE);
            }
            @Override public void onReceivedTitle(WebView view, String title) {
                String u = view.getUrl();
                if (u != null && u.startsWith("http")) notifySiteState(u, title == null ? "" : title);
            }
            @Override public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this).setTitle("Сайт сообщает").setMessage(message)
                        .setPositiveButton("ОК", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface d, int w) { result.confirm(); }
                        })
                        .setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override public void onCancel(DialogInterface d) { result.confirm(); }
                        }).show();
                return true;
            }
            @Override public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this).setTitle("Сайт сообщает").setMessage(message)
                        .setPositiveButton("ОК", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface d, int w) { result.confirm(); }
                        })
                        .setNegativeButton("Отмена", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface d, int w) { result.cancel(); }
                        })
                        .setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override public void onCancel(DialogInterface d) { result.cancel(); }
                        }).show();
                return true;
            }
        });
        siteWeb.setDownloadListener(new DownloadListener() {
            @Override public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                startDownload(url, contentDisposition, mimeType, userAgent);
            }
        });
        siteWeb.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (adBlockOn && request != null && !request.isForMainFrame()) {
                    Uri u = request.getUrl();
                    if (u != null && AdBlocker.isBlocked(u.toString())) {
                        blockedCount.incrementAndGet();
                        return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                    }
                }
                return null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleSiteUri(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleSiteUri(Uri.parse(url));
            }
            @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (url != null && url.startsWith("http")) {
                    String h = hostOf(url);
                    if (h.length() > 0) siteDomain.setText(h);
                }
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (url == null || !url.startsWith("http")) return;
                String h = hostOf(url);
                if (h.length() > 0) siteDomain.setText(h);
                String t = view.getTitle();
                notifySiteState(url, t == null ? "" : t);
            }
        });
        siteLayer.addView(siteWeb, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
    }

    private static String hostOf(String url) {
        try {
            String h = Uri.parse(url).getHost();
            if (h == null) return "";
            h = h.toLowerCase(Locale.US);
            if (h.startsWith("www.")) h = h.substring(4);
            return h;
        } catch (Exception e) {
            return "";
        }
    }

    private static boolean isFileLink(String path) {
        if (path == null) return false;
        String low = path.toLowerCase(Locale.US);
        int slash = low.lastIndexOf('/');
        String seg = slash >= 0 ? low.substring(slash + 1) : low;
        int dot = seg.lastIndexOf('.');
        if (dot < 0 || dot == seg.length() - 1) return false;
        String ext = seg.substring(dot + 1);
        for (String e : FILE_EXT) if (e.equals(ext)) return true;
        return false;
    }

    private boolean handleSiteUri(Uri uri) {
        if (uri == null) return true;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.US);
        if ("http".equals(scheme) || "https".equals(scheme)) {
            String path = uri.getPath();
            if (isFileLink(path)) {
                startDownload(uri.toString(), "", "", null);
                return true;
            }
            return false;
        }
        if ("mailto".equals(scheme) || "tel".equals(scheme)) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) {}
        }
        return true;
    }

    /* ---------- ЗАГРУЗКА ФАЙЛОВ ---------- */

    private void startDownload(final String rawUrl, final String contentDisposition, final String mimeType, final String userAgent) {
        if (rawUrl == null) return;
        final String url = rawUrl.trim();
        if (!(url.startsWith("http://") || url.startsWith("https://"))) return;
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
                checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            pendingDlUrl = url;
            pendingDlDisp = contentDisposition;
            pendingDlMime = mimeType;
            pendingDlUa = userAgent;
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
            return;
        }
        enqueueDownload(url, contentDisposition, mimeType, userAgent);
    }

    private void enqueueDownload(final String url, final String contentDisposition, final String mimeType, final String userAgent) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    String name = URLUtil.guessFileName(url, contentDisposition, mimeType);
                    if (name == null || name.trim().length() == 0) name = "file";
                    name = name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_");
                    if (name.length() > 120) {
                        int dot = name.lastIndexOf('.');
                        String ext = (dot > 0 && name.length() - dot <= 10) ? name.substring(dot) : "";
                        name = name.substring(0, 120 - ext.length()) + ext;
                    }
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setMimeType(mimeType);
                    req.setTitle(name);
                    req.setDescription("Загрузка из LoliSer");
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (cookies != null && cookies.length() > 0) req.addRequestHeader("Cookie", cookies);
                    String ua = (userAgent != null && userAgent.length() > 0) ? userAgent
                            : (siteWeb != null ? siteWeb.getSettings().getUserAgentString() : null);
                    if (ua != null) req.addRequestHeader("User-Agent", ua);
                    req.addRequestHeader("Accept-Language", "ru-RU,ru;q=0.9,en;q=0.8");
                    if (siteWeb != null) {
                        String ref = siteWeb.getUrl();
                        if (ref != null && ref.startsWith("http")) req.addRequestHeader("Referer", ref);
                    }
                    req.setAllowedOverMetered(true);
                    req.setAllowedOverRoaming(true);
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm == null) throw new IllegalStateException("no dm");
                    dm.enqueue(req);
                    Toast.makeText(MainActivity.this, "Скачивание: " + name + " → Загрузки", Toast.LENGTH_LONG).show();
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Не удалось начать скачивание", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_STORAGE) return;
        boolean ok = grantResults != null && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        String u = pendingDlUrl, d = pendingDlDisp, m = pendingDlMime, a = pendingDlUa;
        pendingDlUrl = pendingDlDisp = pendingDlMime = pendingDlUa = null;
        if (ok && u != null) enqueueDownload(u, d, m, a);
        else Toast.makeText(this, "Нужно разрешение на сохранение файлов", Toast.LENGTH_SHORT).show();
    }

    private void showSite(String rawUrl, String title) {
        if (rawUrl == null) return;
        final String url = rawUrl.trim();
        if (!(url.startsWith("http://") || url.startsWith("https://"))) return;
        final String host = hostOf(url);
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (siteWeb == null || siteLayer == null) return;
                siteLayer.setVisibility(View.VISIBLE);
                siteDomain.setText(host.length() > 0 ? host : url);
                siteProgress.setProgress(0);
                siteProgress.setVisibility(View.VISIBLE);
                siteWeb.loadUrl(url);
            }
        });
    }

    private void closeSite(final boolean notifyJs, final boolean exit) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (siteLayer == null || siteLayer.getVisibility() != View.VISIBLE) return;
                siteLayer.setVisibility(View.GONE);
                if (siteWeb != null) {
                    siteWeb.stopLoading();
                    siteWeb.loadUrl("about:blank");
                    siteWeb.clearHistory();
                }
                if (notifyJs && web != null) {
                    try {
                        web.evaluateJavascript("window.LS_ANDROID_SITE_CLOSED&&window.LS_ANDROID_SITE_CLOSED(" + (exit ? "true" : "false") + ")", null);
                    } catch (Exception ignored) {}
                }
            }
        });
    }

    private void siteBackAction() {
        if (siteWeb != null && siteWeb.canGoBack()) { siteWeb.goBack(); return; }
        closeSite(true, false);
    }

    private void notifySiteState(String url, String title) {
        if (web == null) return;
        final String js = "window.LS_ANDROID_SITE_STATE&&window.LS_ANDROID_SITE_STATE(" +
                JSONObject.quote(url) + "," + JSONObject.quote(title == null ? "" : title) + ")";
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (web == null) return;
                try { web.evaluateJavascript(js, null); } catch (Exception ignored) {}
            }
        });
    }

    /** Внешние ссылки открываем в системном браузере, свои ассеты — внутри WebView. */
    private boolean openExternal(Uri uri) {
        if (uri == null) return false;
        String url = uri.toString();
        if (url.startsWith("file:///android_asset/") || url.startsWith("about:")) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Нет приложения для открытия ссылки", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    private final class Bridge {
        @JavascriptInterface
        public void ready() { pageReady = true; deliverPendingUrl(); }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(new Runnable() {
                @Override public void run() { finish(); }
            });
        }

        @JavascriptInterface
        public void toast(final String text) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    Toast.makeText(MainActivity.this, text, Toast.LENGTH_SHORT).show();
                }
            });
        }

        /** Открыть ссылку во внешнем браузере (только явная кнопка «Оригинал»). */
        @JavascriptInterface
        public void openUrl(final String url) {
            if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) return;
            runOnUiThread(new Runnable() {
                @Override public void run() { openExternal(Uri.parse(url)); }
            });
        }

        /** Открыть оригинальный сайт внутри LoliSer. */
        @JavascriptInterface
        public void openSite(final String url, final String title) {
            showSite(url, title);
        }

        /** Закрыть окно сайта по запросу интерфейса. */
        @JavascriptInterface
        public void closeSite() {
            MainActivity.this.closeSite(false, false);
        }

        /** Показать в верхней панели, сохранён ли сайт в закладки. */
        @JavascriptInterface
        public void bookmarkState(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (siteBookmark != null) {
                        siteBookmark.setImageResource(on ? R.drawable.ic_bookmark_fill : R.drawable.ic_bookmark);
                        siteBookmark.setContentDescription(on ? "В закладках" : "В закладки");
                    }
                }
            });
        }

        /** Включение/выключение реальной блокировки рекламы на сайтах. */
        @JavascriptInterface
        public void setAdBlock(boolean on) {
            adBlockOn = on;
        }

        /** Сколько рекламных и трекерных запросов заблокировано. */
        @JavascriptInterface
        public int getBlockedCount() {
            return blockedCount.get();
        }

        /** Является ли LoliSer браузером по умолчанию. */
        @JavascriptInterface
        public boolean isDefaultBrowser() {
            return isDefaultBrowserNative();
        }

        /** Показать системный запрос «сделать браузером по умолчанию». */
        @JavascriptInterface
        public void requestDefaultBrowser() {
            MainActivity.this.requestDefaultBrowser();
        }

        /** Запрос к открытому источнику через нативный слой (см. SearchProxy). */
        @JavascriptInterface
        public void fetch(String url, String id) {
            SearchProxy p = proxy;
            if (p != null) p.fetch(web, url, id);
        }
    }

    /** Кнопка «Назад»: сайт → его история → закрытие окна; затем интерфейс LoliSer. */
    @Override
    public void onBackPressed() {
        if (siteLayer != null && siteLayer.getVisibility() == View.VISIBLE) {
            siteBackAction();
            return;
        }
        if (web == null || !pageReady) {
            super.onBackPressed();
            return;
        }
        web.loadUrl("javascript:(function(){var ok=false;try{ok=!!(window.LS_ANDROID_BACK&&window.LS_ANDROID_BACK());}catch(e){}if(!ok){try{LoliSerApp.exit();}catch(e){}}})()");
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (web != null) web.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onDestroy() {
        if (proxy != null) {
            proxy.shutdown();
            proxy = null;
        }
        if (siteWeb != null) {
            try {
                siteWeb.stopLoading();
                siteWeb.setWebChromeClient(null);
                siteWeb.setWebViewClient(null);
                siteWeb.destroy();
            } catch (Exception ignored) {}
            siteWeb = null;
        }
        if (web != null) {
            web.removeJavascriptInterface("LoliSerApp");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
