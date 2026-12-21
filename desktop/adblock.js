/* LoliSer — список рекламных и трекерных хостов (совпадает с AdBlocker.java) */
'use strict';

const HOSTS = new Set([
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'googletagservices.com', 'google-analytics.com', 'googletagmanager.com',
  'adservice.google.com', 'admob.com', 'adnxs.com', 'adsrvr.org', 'rubiconproject.com', 'pubmatic.com',
  'openx.net', 'openx.com', 'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com',
  'mgid.com', 'media.net', 'smartadserver.com', 'springserve.com', 'teads.tv', 'spotxchange.com',
  'tremorhub.com', 'indexww.com', 'casalemedia.com', 'bidswitch.net', '33across.com', 'contextweb.com',
  'gumgum.com', 'districtm.io', 'advertnative.com', 'loopme.me', 'sharethrough.com', 'revcontent.com',
  'yieldmo.com', 'adsafeprotected.com', 'moatads.com', 'doubleverify.com', 'scorecardresearch.com', 'quantserve.com',
  'amazon-adsystem.com', 'adroll.com', 'propellerads.com', 'popads.net', 'popcash.net', 'adsterra.com',
  'exoclick.com', 'exosrv.com', 'juicyads.com', 'trafficjunky.com', 'trafficfactory.biz', 'clickadu.com',
  'hilltopads.net', 'a-ads.com', 'cointraffic.io', 'onclickads.net', 'onclickmax.com', 'popmyads.com',
  'adcash.com', 'bidvertiser.com', 'zeropark.com', 'kadam.net', 'marketgid.com', 'adfox.ru',
  'adfox.yandex.ru', 'an.yandex.ru', 'yandexadexchange.net', 'ads.vk.com', 'ad.mail.ru', 'ads.mail.ru',
  'banner.mail.ru', 'top-fwz1.mail.ru', 'adriver.ru', 'adriver-sync.ru', 'buzzoola.com', 'otm-r.com',
  'adhigh.net', 'getintent.com', 'inmobi.com', 'applovin.com', 'unityads.unity3d.com', 'vungle.com',
  'chartboost.com', 'startappservice.com', 'tapjoy.com', 'supersonicads.com', 'amazonadsi-a.akamaihd.net', 'ads.yahoo.com',
  'advertising.com', 'adsystem.com', 'adtechus.com', 'advertising.yahoo.com', 'ads.linkedin.com', 'ads.pinterest.com',
  'promotedpin.com', 'sponsored-reddit.com', '2mdn.net', 'adform.net', 'flashtalking.com', 'serving-sys.com',
  'sizmek.com', 'adnxs-simple.com', 'mc.yandex.ru', 'mc.yandex.com', 'metrika.yandex.ru', 'hotjar.com',
  'hotjar.io', 'fullstory.com', 'mouseflow.com', 'clarity.ms', 'mixpanel.com', 'segment.io',
  'segment.com', 'amplitude.com', 'branch.io', 'adjust.com', 'appsflyer.com', 'kochava.com',
  'singular.net', 'tune.com', 'hasoffers.com', 'newrelic.com', 'nr-data.net', 'bugsnag.com',
  'sentry-cdn.com', 'top100.ru',
]);

/** Заблокирован ли URL (по суффиксу хоста). */
function isBlocked(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  const low = rawUrl.toLowerCase();
  if (!low.startsWith('http://') && !low.startsWith('https://')) return false;
  let host;
  try { host = new URL(low).hostname; } catch (e) { return false; }
  host = host.replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (host.startsWith('www.')) host = host.slice(4);
  if (!host) return false;
  let h = host;
  for (;;) {
    if (HOSTS.has(h)) return true;
    const dot = h.indexOf('.');
    if (dot < 0) return false;
    h = h.slice(dot + 1);
  }
}

module.exports = { HOSTS, isBlocked };
