package app.loliser.browser;

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** Простой фильтр рекламных и трекерных хостов для окна сайта. */
final class AdBlocker {
    private static final Set<String> HOSTS = new HashSet<>();

    static {
        String[] list = {
            // Рекламные сети и биржи
            "doubleclick.net", "googlesyndication.com", "googleadservices.com", "googletagservices.com",
            "google-analytics.com", "googletagmanager.com", "adservice.google.com", "admob.com",
            "adnxs.com", "adsrvr.org", "rubiconproject.com", "pubmatic.com", "openx.net", "openx.com",
            "criteo.com", "criteo.net", "taboola.com", "outbrain.com", "mgid.com", "media.net",
            "smartadserver.com", "springserve.com", "teads.tv", "spotxchange.com", "tremorhub.com",
            "indexww.com", "casalemedia.com", "bidswitch.net", "33across.com", "contextweb.com",
            "gumgum.com", "districtm.io", "advertnative.com", "loopme.me", "sharethrough.com",
            "revcontent.com", "yieldmo.com", "adsafeprotected.com", "moatads.com", "doubleverify.com",
            "scorecardresearch.com", "quantserve.com", "amazon-adsystem.com", "adroll.com",
            "propellerads.com", "popads.net", "popcash.net", "adsterra.com", "exoclick.com",
            "exosrv.com", "juicyads.com", "trafficjunky.com", "trafficfactory.biz", "clickadu.com",
            "hilltopads.net", "a-ads.com", "cointraffic.io", "onclickads.net", "onclickmax.com",
            "popmyads.com", "adcash.com", "bidvertiser.com", "zeropark.com", "kadam.net",
            "marketgid.com", "adfox.ru", "adfox.yandex.ru", "an.yandex.ru", "yandexadexchange.net",
            "ads.vk.com", "ad.mail.ru", "ads.mail.ru", "banner.mail.ru", "top-fwz1.mail.ru",
            "adriver.ru", "adriver-sync.ru", "buzzoola.com", "otm-r.com", "adhigh.net", "getintent.com",
            "inmobi.com", "applovin.com", "unityads.unity3d.com", "vungle.com", "chartboost.com",
            "startappservice.com", "tapjoy.com", "supersonicads.com", "amazonadsi-a.akamaihd.net",
            "ads.yahoo.com", "advertising.com", "adsystem.com", "adtechus.com", "advertising.yahoo.com",
            "ads.linkedin.com", "ads.pinterest.com", "promotedpin.com", "sponsored-reddit.com",
            "2mdn.net", "adform.net", "flashtalking.com", "serving-sys.com", "sizmek.com", "adnxs-simple.com",
            // Трекеры и аналитика
            "mc.yandex.ru", "mc.yandex.com", "metrika.yandex.ru", "hotjar.com", "hotjar.io",
            "fullstory.com", "mouseflow.com", "clarity.ms", "mixpanel.com", "segment.io",
            "segment.com", "amplitude.com", "branch.io", "adjust.com", "appsflyer.com",
            "kochava.com", "singular.net", "tune.com", "hasoffers.com", "newrelic.com",
            "nr-data.net", "bugsnag.com", "sentry-cdn.com", "top100.ru"
        };
        for (String h : list) HOSTS.add(h);
    }

    private AdBlocker() {}

    static boolean isBlocked(String rawUrl) {
        if (rawUrl == null) return false;
        String low = rawUrl.toLowerCase(Locale.US);
        if (!low.startsWith("http://") && !low.startsWith("https://")) return false;
        int start = low.indexOf("://") + 3;
        int end = low.indexOf('/', start);
        String host = end < 0 ? low.substring(start) : low.substring(start, end);
        int at = host.indexOf('@');
        if (at >= 0) host = host.substring(at + 1);
        int colon = host.indexOf(':');
        if (colon >= 0) host = host.substring(0, colon);
        if (host.startsWith("www.")) host = host.substring(4);
        if (host.length() == 0) return false;
        String h = host;
        while (h.indexOf('.') >= 0) {
            if (HOSTS.contains(h)) return true;
            int dot = h.indexOf('.');
            h = h.substring(dot + 1);
        }
        return false;
    }
}
