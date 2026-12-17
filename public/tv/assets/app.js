/* Mowj TV — lightweight, remote-friendly live TV for TV browsers.
 * Plain ES5 on purpose: older Samsung/LG TV engines do not understand
 * arrow functions, optional catch bindings or optional chaining. */
(function () {
  "use strict";

  var DATA = "data/";
  var gem = window.MowjGem;

  var REMOTE_BASE = "https://iptv-org.github.io/iptv/";
  var REMOTE_SOURCES = {
    fas: ["languages/fas", "countries/af", "countries/tj"],
    tr: ["countries/tr"],
    sports: ["categories/sports"],
    music: ["categories/music"],
    kids: ["categories/kids", "categories/animation"],
    cooking: ["categories/cooking"],
    documentary: ["categories/documentary", "categories/science", "categories/education"],
  };
  var REMOTE_TIMEOUT_MS = 4500;
  var REMOTE_FRESH_MS = 12 * 3600 * 1000;   // a list read online is reused for 12h without any network
  var REMOTE_DOWN_MS = 24 * 3600 * 1000;    // after a failed try, go straight to the bundled copy for a day
  var REMOTE_DOWN_KEY = "mowj-tv-remote-down";

  var CATEGORY_GROUPS = { persian: "دسته بندی", topic: "موضوع", region: "منطقه" };
  var GROUP_ORDER = ["persian", "topic", "region"];

  var CATEGORIES = [
    { key: "fav", group: "persian", title: "محبوب ها", icon: "star", favorites: true },
    { key: "fas", group: "persian", title: "شبکه های فارسی", icon: "tv" },
    { key: "all", group: "persian", title: "همه شبکه ها", icon: "grid", timeout: 60000 },
    { key: "recent", group: "persian", title: "تاریخچه پخش", recent: true },
    { key: "news", group: "topic", title: "خبری", icon: "news" },
    { key: "sports", group: "topic", title: "ورزشی", icon: "ball" },
    { key: "music", group: "topic", title: "موسیقی", icon: "music" },
    { key: "movies", group: "topic", title: "فیلم و سریال", icon: "film" },
    { key: "kids", group: "topic", title: "کودک", icon: "kids" },
    { key: "documentary", group: "topic", title: "مستند و علمی", icon: "leaf" },
    { key: "cooking", group: "topic", title: "آشپزی", icon: "cooking" },
    { key: "entertainment", group: "topic", title: "سرگرمی", icon: "spark" },
    { key: "tr", group: "region", title: "ترکیه", icon: "pin" },
    { key: "mideast", group: "region", title: "خاورمیانه و عربی", icon: "pin" },
    { key: "eur", group: "region", title: "اروپا", icon: "pin" },
    { key: "asia", group: "region", title: "آسیا", icon: "pin" },
    { key: "amer", group: "region", title: "آمریکا", icon: "pin" },
  ];

  // Updated URLs precede the original feeds.
  var STREAM_FIXES = {
    "GZT.tr": ["https://gzttv-live.lg.mncdn.com/gzttv-live/gzttv/playlist.m3u8"],
    "TVNET.tr": ["https://tvnet-live.lg.mncdn.com/tvnet-live/tvnet/playlist.m3u8"],
  };

  // Hosts restricted to the broadcaster website.
  var CORS_LOCKED_HOSTS = ["ncdn.telewebion.ir"];

  var GROUPS = {
    animation: "انیمیشن", auto: "خودرو", business: "اقتصادی", classic: "کلاسیک",
    comedy: "کمدی", cooking: "آشپزی", culture: "فرهنگی", documentary: "مستند",
    education: "آموزشی", entertainment: "سرگرمی", family: "خانواده", general: "عمومی",
    kids: "کودک", legislative: "پارلمانی", lifestyle: "سبک زندگی", movies: "فیلم",
    music: "موسیقی", news: "خبری", outdoor: "طبیعت", public: "عمومی", relax: "آرامش",
    religious: "مذهبی", science: "علمی", series: "سریال", shop: "خرید", sports: "ورزشی",
    travel: "گردشگری", weather: "هواشناسی",
  };

  var PREFS_KEY = "mowj-tv-prefs-v2";
  var STATUS_KEY = "mowj-tv-status-v2";
  var CACHE_PREFIX = "v3:";                 // lists cached by earlier versions are ignored and removed
  var STATUS_OK_TTL = 12 * 3600 * 1000;
  var STATUS_BAD_TTL = 3 * 3600 * 1000;
  var STATUS_UNREACHABLE_TTL = 20 * 60 * 1000;
  var PROBE_DWELL_MS = 900;                  // only probe a channel the user rests on
  var PROBE_TIMEOUT_MS = 6000;
  var PROBE_SESSION_LIMIT = 60;
  var RANK_OK_MS = 14 * 24 * 3600 * 1000;    // a channel that played stays near the top for two weeks
  var RANK_BAD_MS = 7 * 24 * 3600 * 1000;    // a hard failure (HTTP error) sinks it for a week
  var RANK_REPEAT_FAIL_MS = 3 * 24 * 3600 * 1000; // repeated "no answer" sinks it for three days
  var RANK_ONE_FAIL_MS = 6 * 3600 * 1000;    // a single "no answer" only for a few hours
  var STATUS_MAX_ENTRIES = 1500;
  var SCAN_CONCURRENCY = 2;
  var SCAN_LIMIT = 200;                      // one "check" press probes at most this many channels
  var SOURCE_LIMIT = 4;                     // bound retries on channels with dozens of mirrors
  var START_TIMEOUT_MS = 20000;              // per source, before trying the next one
  var RECONNECT_DELAYS = [1000, 3000, 6000, 12000, 20000, 30000];
  var AUTO_RETRY_DELAYS = [6000, 15000];     // after every source failed with a transient error
  var STALL_SPINNER_MS = 3000;
  var STALL_LOWER_MS = 7000;
  var STALL_RECONNECT_MS = 25000;
  var AUTO_MAX_HEIGHT = 480;
  var AUTO_FULLSCREEN_MS = 30000;            // playing and no input for this long: go fullscreen
  var HLS_URL = "assets/vendor/hls.min.js?v=1.6.16";
  var XLINK = "http://www.w3.org/1999/xlink";
  var SVG_NS = "http://www.w3.org/2000/svg";

  // Small helpers

  function $(id) {
    return document.getElementById(id);
  }

  function now() {
    return Date.now();
  }

  function fa(value) {
    return String(value).replace(/[0-9]/g, function (d) {
      return "۰۱۲۳۴۵۶۷۸۹".charAt(Number(d));
    });
  }

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[يى]/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/[ۀة]/g, "ه")
      .replace(/[إأٱآ]/g, "ا")
      .replace(/[ً-ٰٟ‌]/g, "")
      .replace(/[۰-۹]/g, function (d) {
        return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d));
      })
      .replace(/\s+/g, " ")
      .trim();
  }

  function setHidden(el, hidden) {
    if (el) el.classList[hidden ? "add" : "remove"]("is-hidden");
  }

  function setIcon(useEl, name) {
    useEl.setAttributeNS(XLINK, "xlink:href", "#" + name);
  }

  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function removeKey(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      /* best effort */
    }
  }

  function isVisible(el) {
    return Boolean(el && el.getClientRects().length && !el.disabled);
  }

  var toastTimer = null;
  function toast(message, ms) {
    var el = $("toast");
    clearTimeout(toastTimer);
    el.textContent = message;
    setHidden(el, false);
    toastTimer = setTimeout(function () {
      setHidden(el, true);
    }, ms || 3000);
  }

  // Preferences (with migration from the first release)

  var prefs = (function () {
    var p = readJson(PREFS_KEY, null);
    var defaults = {
      cat: "fas",
      quality: "auto",
      volume: 1,
      muted: false,
      favorites: [],
      pendingFavoriteIds: [],
      lastId: "",
      sleepUntil: 0,
    };
    if (!p || typeof p !== "object") {
      var old = readJson("mowj-tv-preferences-v1", null);
      p = {};
      if (old && typeof old === "object") {
        if (typeof old.volume === "number") p.volume = old.volume;
        p.muted = Boolean(old.muted);
        if (Array.isArray(old.favorites)) p.pendingFavoriteIds = old.favorites.slice(0, 200);
        if (old.lastChannel) p.lastId = String(old.lastChannel);
        if (old.lastSource && old.lastSource !== "all") p.cat = old.lastSource;
      }
    }
    Object.keys(defaults).forEach(function (key) {
      if (typeof p[key] === "undefined") p[key] = defaults[key];
    });
    if (!Array.isArray(p.favorites)) p.favorites = [];
    if (!Array.isArray(p.pendingFavoriteIds)) p.pendingFavoriteIds = [];
    if (p.quality !== "auto" && !(Number(p.quality) > 0)) p.quality = "auto";
    p.volume = Math.max(0, Math.min(1, Number(p.volume)));
    if (!isFinite(p.volume)) p.volume = 1;
    return p;
  })();

  function cleanupOldStorage() {
    try {
      var stale = [];
      for (var i = 0; i < localStorage.length; i += 1) {
        var key = localStorage.key(i);
        if (key && (key.indexOf("mowj-tv-playlist-v1-") === 0 || key.indexOf("mowj-tv-health-v1-") === 0 ||
          (key.indexOf("mowj-tv-list-") === 0 && key.indexOf("mowj-tv-list-" + CACHE_PREFIX) !== 0))) {
          stale.push(key);
        }
      }
      stale.forEach(removeKey);
      removeKey("mowj-tv-preferences-v1");
      if (window.indexedDB && indexedDB.deleteDatabase) {
        indexedDB.deleteDatabase("mowj-tv-cache-v2");
        indexedDB.deleteDatabase("mowj-tv"); // lists downloaded from IPTV-ORG by earlier versions
        indexedDB.deleteDatabase("mowj-tv-local"); // M3U lists of the first self-hosted version
      }
    } catch (e) {
      /* best effort */
    }
  }

  function savePrefs() {
    writeJson(PREFS_KEY, prefs);
  }

  /* ---------------- *
   * Channel status (results of real playback and of lazy probes)
   * code: 1 = works, 2 = broken (HTTP error), 3 = unreachable (maybe temporary)
   * Stored per device as [code, time, consecutive failures, last success].
   * ---------------- */

  var statusMap = readJson(STATUS_KEY, {}) || {};
  var ROUTES_KEY = "mowj-tv-routes-v1";
  var routes = readJson(ROUTES_KEY, {}) || {};

  // Probes expire independently of the last successful playback route.
  function getStatus(id) {
    var rec = statusMap[id];
    if (!rec) return 0;
    var ttl = rec[0] === 1 ? STATUS_OK_TTL : rec[0] === 2 ? STATUS_BAD_TTL : STATUS_UNREACHABLE_TTL;
    if (now() - rec[1] > ttl) return 0;
    return rec[0];
  }

  // Rank: 0 played recently, 1 unknown, 2 usually fails.
  function rankOf(id) {
    var rec = statusMap[id];
    if (!rec) return 1;
    var age = now() - rec[1];
    var fails = rec[2] || 1;
    var okAt = rec[3] || (rec[0] === 1 ? rec[1] : 0);
    if (rec[0] === 1) return age < RANK_OK_MS ? 0 : 1;
    if (rec[0] === 2) return age < RANK_BAD_MS ? 2 : 1;
    if (fails >= 2) return age < RANK_REPEAT_FAIL_MS ? 2 : 1;
    // One "no answer" after recent successes is probably a hiccup, not a dead channel.
    if (okAt && now() - okAt < RANK_OK_MS) return 1;
    return age < RANK_ONE_FAIL_MS ? 2 : 1;
  }

  var statusSaveTimer = null;
  function setStatus(id, code) {
    if (!id) return;
    var old = statusMap[id] || [0, 0, 0, 0];
    var okAt = old[3] || (old[0] === 1 ? old[1] : 0);
    var fails = code === 1 ? 0 : old[0] && old[0] !== 1 ? (old[2] || 1) + 1 : 1;
    statusMap[id] = [code, now(), fails, code === 1 ? now() : okAt];
    clearTimeout(statusSaveTimer);
    statusSaveTimer = setTimeout(function () {
      var keys = Object.keys(statusMap);
      if (keys.length > STATUS_MAX_ENTRIES) {
        keys.sort(function (a, b) {
          return statusMap[a][1] - statusMap[b][1];
        });
        keys.slice(0, keys.length - STATUS_MAX_ENTRIES).forEach(function (key) {
          delete statusMap[key];
        });
      }
      writeJson(STATUS_KEY, statusMap);
    }, 800);
    list.refreshRow(id);
  }

  /* Playable first, "usually fails here" last. Stable, so the playlist's own
   * order is kept inside each group. Numbers follow the order on screen. */
  function orderChannels(channels) {
    if (state.cat.recent) {
      channels.forEach(function (item, i) { item.num = i + 1; });
      return channels;
    }
    if (state.cat.key === "fas") channels = channels.slice().sort(function (a,b) {
      return (priority[a.base] || 999) - (priority[b.base] || 999);
    });
    var groups = [[], [], []];
    channels.forEach(function (c) { groups[rankOf(c.id)].push(c); });
    var sorted = groups[0].concat(groups[1], groups[2]);
    sorted.forEach(function (c, index) { c.num = index + 1; });
    return sorted;
  }

  // Playlist cache (IndexedDB, falling back to localStorage for small lists)

  var dbPromise = null;
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      var done = false;
      function finish(db) {
        if (done) return;
        done = true;
        resolve(db);
      }
      setTimeout(function () {
        finish(null);
      }, 4000);
      try {
        var req = indexedDB.open("mowj-tv-data", 1);
        req.onupgradeneeded = function () {
          req.result.createObjectStore("lists", { keyPath: "k" });
        };
        req.onsuccess = function () {
          finish(req.result);
        };
        req.onerror = function () {
          finish(null);
        };
        req.onblocked = req.onerror;
      } catch (e) {
        finish(null);
      }
    });
    return dbPromise;
  }

  function cacheGet(key) {
    return openDb().then(function (db) {
      var local = readJson("mowj-tv-list-" + key, null);
      if (!db) return local;
      return new Promise(function (resolve) {
        try {
          var req = db.transaction("lists", "readonly").objectStore("lists").get(key);
          req.onsuccess = function () {
            resolve(req.result || local);
          };
          req.onerror = function () {
            resolve(local);
          };
        } catch (e) {
          resolve(local);
        }
      });
    });
  }

  function cachePut(key, text, version) {
    var record = { k: key, t: now(), v: version || "", text: text };
    openDb().then(function (db) {
      if (db) {
        try {
          db.transaction("lists", "readwrite").objectStore("lists").put(record);
          return;
        } catch (e) {
          /* fall through to localStorage */
        }
      }
      if (text.length < 1500000) writeJson("mowj-tv-list-" + key, record);
    });
  }

  // Older TV browsers have no fetch(); XMLHttpRequest works everywhere.
  function xhrText(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open("GET", url, true);
      xhr.timeout = timeoutMs;
      xhr.onload = function () {
        // status 0 with a body: a page opened from a file or a local WebView
        if ((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.responseText)) resolve(xhr.responseText);
        else reject(new Error("HTTP " + xhr.status));
      };
      xhr.onerror = function () {
        reject(new Error("network"));
      };
      xhr.ontimeout = function () {
        reject(new Error("timeout"));
      };
      xhr.send();
    });
  }

  function fetchText(url, timeoutMs, reload) {
    if (typeof fetch !== "function") return xhrText(url, timeoutMs);
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (controller) controller.abort();
    }, timeoutMs);
    var options = { credentials: "omit", cache: reload ? "reload" : "default" };
    if (controller) options.signal = controller.signal;
    return fetch(url, options).then(function (response) {
      clearTimeout(timer);
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.text();
    }, function (error) {
      clearTimeout(timer);
      if (location.protocol === "file:") return xhrText(url, timeoutMs);
      throw error.name === "AbortError" ? new Error("timeout") : new Error("network");
    });
  }

  /* data/index.json names the data version; a cached list from another
   * version is dropped, and list URLs carry the version so no proxy or
   * browser cache can serve an old file. */
  var dataIndexPromise = null;
  function loadDataIndex() {
    if (!dataIndexPromise) {
      dataIndexPromise = fetchText(DATA + "index.json", 10000, true).then(function (text) {
        var index = JSON.parse(text);
        return index && index.v ? index : null;
      }).catch(function (error) {
        if (window.console) console.warn("[mowj] " + DATA + "index.json: " + error.message);
        dataIndexPromise = null; // try again on the next category
        return null;
      });
    }
    return dataIndexPromise;
  }

  function listUrl(cat, index) {
    return DATA + cat.key + ".json" + (index ? "?v=" + encodeURIComponent(index.v) : "");
  }

  // Channel lists (JSON built by scripts/build-data.mjs)

  // "?strict=1" lets a local http:// preview behave like the HTTPS site.
  var pageIsHttps = location.protocol === "https:" || /[?&]strict=1/.test(location.search);
  var hiddenCount = 0;

  function sourcePlayable(source) {
    if (!/^https?:\/\//i.test(source.url)) return false;
    if (pageIsHttps && /^http:\/\//i.test(source.url)) return false; // mixed content is always blocked
    if (source.ref || source.ua) return false; // browsers cannot send a custom Referer/User-Agent
    if (/\.mpd(?:$|[?#])/i.test(source.url)) return false; // DASH is not supported here
    var host = (source.url.split("/")[2] || "").toLowerCase();
    if (CORS_LOCKED_HOSTS.indexOf(host) !== -1) return false;
    return true;
  }

  // Only logos that ship with the app (logos/...); never a request to another host.
  function localLogo(url) {
    url = String(url || "");
    return /^logos\/[\w.-]+\.webp$/.test(url) ? url : "";
  }

  // Row layout: [id, name, logo file, group, height, flags (1 geo, 2 not 24/7), [urls]]
  function parseList(data, isolated) {
    if (!data || !Array.isArray(data.c)) throw new Error("bad list");
    if (!isolated) hiddenCount = Number(data.hidden) || 0;
    if (gem && !isolated) gem.extend(data.c, state.cat);
    var channels = [];
    for (var i = 0; i < data.c.length; i += 1) {
      var row = data.c[i];
      var base = String(row[0] || "").split("@")[0];
      var sources = [];
      var urls = row[6] || [];
      for (var u = 0; u < urls.length; u += 1) {
        if (sourcePlayable({ url: urls[u] })) sources.push({ url: urls[u] });
      }
      var fixes = STREAM_FIXES[base];
      if (fixes) {
        sources = fixes.map(function (url) {
          return { url: url };
        }).concat(sources.filter(function (src) {
          return fixes.indexOf(src.url) === -1;
        }));
      }
      if (!sources.length) {
        if (!isolated) hiddenCount += 1;
        continue;
      }
      var flags = Number(row[5]) || 0;
      channels.push({
        id: row[0] || "n:" + normalize(row[1]),
        base: base,
        name: row[1] || "بدون نام",
        logo: row[2] ? localLogo("logos/" + row[2]) : "",
        group: GROUPS[row[3]] || "",
        quality: Number(row[4]) || 0,
        geo: (flags & 1) === 1,
        part: (flags & 2) === 2,
        sources: sources,
        rejected: 0,
      });
    }
    return channels;
  }

  // App state

  var state = {
    cat: null,
    channels: [],
    view: [],
    query: "",
    loadToken: 0,
    savedAt: 0,
    source: "",
    current: null,
  };

  function categoryByKey(key) {
    if (typeof key === "string" && key.indexOf("country-") === 0) {
      var match = (window.MowjCatalog || {countries:[]}).countries.find(function (c) {return c.code === key.slice(8);});
      if (match) return {key:key, title:match.title, country:match.code};
    }
    for (var i = 0; i < CATEGORIES.length; i += 1) {
      if (CATEGORIES[i].key === key) return CATEGORIES[i];
    }
    return null;
  }

  function isFavorite(id) {
    for (var i = 0; i < prefs.favorites.length; i += 1) {
      if (prefs.favorites[i].id === id) return true;
    }
    return false;
  }

  function favoriteRecord(channel) {
    return {
      id: channel.id,
      base: channel.base,
      name: channel.name,
      logo: channel.logo,
      group: channel.group,
      quality: channel.quality,
      sources: channel.sources.slice(0, SOURCE_LIMIT),
    };
  }

  // Virtualised channel list

  var list = (function () {
    var el = $("list");
    var rows = Object.create(null); // index -> element
    var rowHeight = 0, minRow = 0, rowGap = 0;
    var focusIndex = 0;

    function measure() {
      var probe = document.createElement("div");
      probe.className = "row";
      probe.style.visibility = "hidden";
      el.appendChild(probe);
      minRow = probe.getBoundingClientRect().height || 50;
      rowGap = parseFloat(getComputedStyle(probe).marginTop) || 0;
      el.removeChild(probe);
    }

    function statusClass(channel) {
      var code = getStatus(channel.id);
      var dim = rankOf(channel.id) === 2 ? " is-dim" : "";
      if (probe.isChecking(channel.id)) return "s-checking" + dim;
      return (code === 1 ? "s-ok" : code ? "s-bad" : "") + dim;
    }

    function metaText(channel) {
      var code = getStatus(channel.id);
      if (code === 2) return "فعلا پخش نمی شود";
      if (code === 3) return "پاسخ نداد · شاید موقت";
      if (rankOf(channel.id) === 2) return "معمولا روی این اینترنت پخش نمی شود";
      var parts = [];
      if (channel.group) parts.push(channel.group);

      if (channel.part) parts.push("پخش غیرمداوم");
      if (channel.geo) parts.push("محدودیت منطقه ای");
      return parts.join(" · ");
    }

    function fillRow(row, channel) {
      var active = state.current && state.current.id === channel.id;
      var label = active && route ? routeText() : "";
      row.className = "row " + statusClass(channel) + (active ? " is-playing" : "");
      row.setAttribute("data-via", routes[channel.id] || "");
      row.classList.toggle("previewed", !state.current && previewChannel === channel);
      row.querySelector(".row-meta").textContent = label || metaText(channel);
      row.setAttribute("aria-label", fa(channel.num) + " " + displayName(channel) + (label ? " " + label : ""));
      row.setAttribute("aria-selected", active ? "true" : "false");
    }

    function buildRow(index) {
      var channel = state.view[index];
      var row = document.createElement("button");
      row.type = "button";
      row.tabIndex = -1;
      row.setAttribute("role", "option");
      row.setAttribute("data-i", String(index));

      var num = document.createElement("span");
      num.className = "row-num";
      num.textContent = fa(channel.num);
      var logo = document.createElement("span");
      logo.className = "logo";
      paintLogo(logo, channel);
      var copy = document.createElement("span");
      copy.className = "row-copy";
      var name = document.createElement("span");
      name.className = "row-name";
      name.textContent = displayName(channel);
      name.dir = "auto";
      var meta = document.createElement("span");
      meta.className = "row-meta";
      copy.appendChild(name);
      copy.appendChild(meta);
      var tag = document.createElement("span");
      tag.className = "row-tag";
      tag.textContent = (isFavorite(channel.id) && state.cat && !state.cat.favorites ? "★ " : "") +
        (channel.quality ? fa(channel.quality) + "p" : "");
      var dot = document.createElement("span");
      dot.className = "dot";

      row.appendChild(num);
      row.appendChild(logo);
      row.appendChild(copy);
      row.appendChild(tag);
      row.appendChild(dot);
      fillRow(row, channel);
      return row;
    }

    // Whole rows keep D-pad paging predictable on TV.
    var page = 0;
    var perPage = 1;
    var pagePrev = $("pagePrev");
    var pageNext = $("pageNext");
    var pageInfo = $("pageInfo");
    var pagerEl = $("pager");

    function layout() {
      if (!rowHeight) measure();
      // Reserve navigation only if the unpaged list cannot fit all the rows.
      var height = el.getBoundingClientRect().height;
      var stacked = !window.matchMedia || !window.matchMedia(MOBILE_QUERY).matches;
      var full = height;
      if (stacked && pagerEl.offsetHeight) {
        full += pagerEl.getBoundingClientRect().height + parseFloat(getComputedStyle(pagerEl).marginTop);
      }
      var needsPager = state.view.length > Math.max(1, Math.floor((full-rowGap)/minRow));
      if (needsPager === pagerEl.classList.contains("is-hidden")) {
        setHidden(pagerEl,!needsPager);
        height = el.getBoundingClientRect().height;
      }
      var usable = Math.max(1,height-rowGap);
      perPage = Math.max(1, Math.floor(usable / minRow));
      rowHeight = usable / perPage;
    }

    function pageCount() {
      return Math.max(1, Math.ceil(state.view.length / perPage));
    }

    function updatePager() {
      var pages = pageCount();
      setHidden(pagerEl, pages < 2 || el.classList.contains("is-hidden"));
      pagePrev.classList.toggle("is-off", page === 0);
      pageNext.classList.toggle("is-off", page >= pages - 1);
      pagePrev.setAttribute("aria-disabled", page === 0 ? "true" : "false");
      pageNext.setAttribute("aria-disabled", page >= pages - 1 ? "true" : "false");
      pageInfo.textContent = fa(page + 1) + " از " + fa(pages);
    }

    function render() {
      var total = state.view.length;
      page = Math.max(0, Math.min(page, pageCount() - 1));
      var first = page * perPage;
      var last = Math.min(total, first + perPage) - 1;
      Object.keys(rows).forEach(function (key) {
        var i = Number(key);
        if (i < first || i > last || !state.view[i]) {
          el.removeChild(rows[key]);
          delete rows[key];
        }
      });
      for (var i = first; i <= last; i += 1) {
        if (!rows[i]) {
          rows[i] = buildRow(i);
          el.appendChild(rows[i]);
        }
        rows[i].style.top = (i - first) * rowHeight + "px";
        rows[i].style.height = rowHeight + "px";
      }
      updatePager();
    }

    function reset(keepIndex) {
      Object.keys(rows).forEach(function (key) {
        el.removeChild(rows[key]);
      });
      rows = Object.create(null);
      layout();
      focusIndex = Math.max(0, Math.min(keepIndex || 0, state.view.length - 1));
      page = Math.floor(focusIndex / perPage);
      render();
    }

    function select(index) {
      focusIndex = Math.max(0, Math.min(index, state.view.length - 1));
      if (rowHeight && rows[focusIndex]) return;
      if (!rowHeight) layout();
      page = Math.floor(focusIndex / perPage);
      render();
    }

    function focus(index) {
      if (!state.view.length) return false;
      select(index);
      var row = rows[focusIndex];
      if (row) {
        try {
          row.focus({ preventScroll: true });
        } catch (e) {
          row.focus();
        }
      }
      return true;
    }

    // Keep the cursor in the same slot.
    function turnPage(delta) {
      if (!rowHeight) layout();
      var target = page + delta;
      if (target < 0 || target >= pageCount()) return false;
      var slot = Math.max(0, focusIndex - page * perPage);
      var inList = el.contains(document.activeElement);
      page = target;
      focusIndex = Math.min(state.view.length - 1, page * perPage + slot);
      if (inList) focus(focusIndex);
      else {
        preview(state.view[focusIndex]);
        render();
      }
      return true;
    }

    function refreshRow(id) {
      Object.keys(rows).forEach(function (key) {
        var channel = state.view[Number(key)];
        if (channel && (!id || channel.id === id)) fillRow(rows[key], channel);
      });
    }

    function indexOfId(id) {
      for (var i = 0; i < state.view.length; i += 1) {
        if (state.view[i].id === id) return i;
      }
      return -1;
    }

    pagePrev.addEventListener("click", function () {
      turnPage(-1);
    });
    pageNext.addEventListener("click", function () {
      turnPage(1);
    });

    var wheelAt = 0;
    el.addEventListener("wheel", function (event) {
      event.preventDefault();
      if (now() - wheelAt < 280 || !event.deltaY) return;
      wheelAt = now();
      turnPage(event.deltaY > 0 ? 1 : -1);
    }, { passive: false });

    var resizeTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        var hadFocus = el.contains(document.activeElement);
        rowHeight = 0;
        if (el.classList.contains("is-hidden")) return;
        if (hadFocus) focus(focusIndex);
        else reset(focusIndex);
      }, 150);
    });

    el.addEventListener("click", function (event) {
      var row = event.target.closest ? event.target.closest(".row") : null;
      if (!row) return;
      var index = Number(row.getAttribute("data-i"));
      focusIndex = index;
      activate(index);
    });

    el.addEventListener("focusin", function (event) {
      var row = event.target;
      if (!row.classList || !row.classList.contains("row")) return;
      focusIndex = Number(row.getAttribute("data-i"));
      preview(state.view[focusIndex]);
      probe.schedule(state.view[focusIndex]);
    });

    el.addEventListener("focusout", function () {
      probe.cancelDwell();
    });

    function activate(index) {
      var channel = state.view[index];
      if (!channel) return;
      if (state.current && state.current.id === channel.id && player.isActive()) {
        fullscreen.enter();
        return;
      }
      player.play(channel);
    }

    return {
      el: el,
      reset: reset,
      select: select,
      markPreview: function (channel) {
        var old = el.querySelector(".previewed");
        if (old) old.classList.remove("previewed");
        if (channel && rows[focusIndex]) rows[focusIndex].classList.add("previewed");
      },
      focus: focus,
      focusCurrent: function () {
        return focus(focusIndex);
      },
      refreshRow: refreshRow,
      refreshAll: function () {
        refreshRow(null);
      },
      indexOfId: indexOfId,
      getFocusIndex: function () {
        return focusIndex;
      },
      activate: activate,
      turnPage: turnPage,
      updatePager: function () {
        updatePager();
      },
      hasFocus: function () {
        return el.contains(document.activeElement);
      },
    };
  })();

  function paintLogo(container, channel) {
    container.textContent = "";
    var initial = document.createElement("span");
    initial.textContent = (channel.name || "؟").charAt(0).toUpperCase();
    container.appendChild(initial);
    // Favorites saved by older versions may hold an outside URL: show the initial instead.
    var url = localLogo(channel.logo);
    if (!url) return;
    var img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    img.onerror = function () {
      if (img.parentNode) img.parentNode.removeChild(img);
    };
    img.onload = function () {
      initial.style.visibility = "hidden";
    };
    img.src = url;
    container.appendChild(img);
  }

  /* ---------------- *
   * Lazy health probe: a single small manifest request, only for the
   * channel the user is resting on, never while playback is struggling.
   * ---------------- */

  var probe = (function () {
    var dwellTimer = null;
    var count = 0;
    var checking = Object.create(null); // id -> AbortController
    var api = {};

    api.isChecking = function (id) {
      return Boolean(checking[id]);
    };

    api.busy = function () {
      return Object.keys(checking).length > 0;
    };

    api.canProbe = function (channel) {
      if (typeof fetch !== "function" || !channel) return false;
      var url = channel && channel.sources[0] && channel.sources[0].url;
      return Boolean(url && url.indexOf("/gem.php?") < 0 && /\.m3u8(?:$|[?#])/i.test(url) && typeof AbortController !== "undefined");
    };

    api.cancelDwell = function () {
      clearTimeout(dwellTimer);
      dwellTimer = null;
    };

    api.schedule = function (channel) {
      api.cancelDwell();
      if (!channel || api.busy() || count >= PROBE_SESSION_LIMIT) return;
      if (getStatus(channel.id) || navigator.onLine === false || !api.canProbe(channel)) return;
      dwellTimer = setTimeout(function () {
        dwellTimer = null;
        if (!player.allowsBackgroundTraffic()) return;
        count += 1;
        api.check(channel);
      }, PROBE_DWELL_MS);
    };

    api.abort = function (id) {
      if (checking[id]) checking[id].abort();
    };

    api.abortAll = function () {
      Object.keys(checking).forEach(api.abort);
    };

    // A failed primary is not a failed channel. Check the same URLs as playback.
    api.check = function (channel) {
      if (!api.canProbe(channel) || checking[channel.id]) return Promise.resolve(0);
      var sources = channel.sources.slice(0, SOURCE_LIMIT);
      var transient = false;
      function done(code) {
        delete checking[channel.id];
        if (code) setStatus(channel.id, code);
        else list.refreshRow(channel.id);
        return code;
      }
      function attempt(index) {
        if (index >= sources.length) return done(gem && gem.supports(channel) ? 0 : transient ? 3 : 2);
        var url = sources[index].url;
        if (url.indexOf("/gem.php?") >= 0 || !/\.m3u8(?:$|[?#])/i.test(url)) return done(0);
        var controller = new AbortController();
        var timedOut = false;
        checking[channel.id] = controller;
        var timer = setTimeout(function () {
          timedOut = true;
          controller.abort();
        }, PROBE_TIMEOUT_MS);
        return fetch(url, { credentials: "omit", cache: "no-store", signal: controller.signal })
          .then(function (response) {
            if (!response.ok) {
              if (response.status >= 500 || response.status === 408 || response.status === 429) transient = true;
              return false;
            }
            return response.text().then(function (text) {
              return /^\s*#EXTM3U/.test(text) && /#EXT(?:INF|-X-STREAM-INF):/.test(text);
            });
          }).then(function (ok) {
            clearTimeout(timer);
            if (controller.signal.aborted && !timedOut) return done(0);
            if (!ok) return attempt(index + 1);
            if (index) channel.sources.unshift(channel.sources.splice(index, 1)[0]);
            return done(1);
          }, function () {
            clearTimeout(timer);
            if (controller.signal.aborted && !timedOut) return done(0);
            transient = true;
            return attempt(index + 1);
          });
      }
      var result = attempt(0);
      list.refreshRow(channel.id);
      return result;
    };

    return api;
  })();

  /* Scan stale channels in pairs, yielding to playback. Sort once on completion. */

  var scan = (function () {
    var queue = [];
    var running = 0;
    var active = false;
    var checked = 0;
    var total = 0;
    var waitTimer = null;
    var scanId = 0;

    function button() {
      return $("scanBtn");
    }

    function label() {
      var btn = button();
      $("scanLabel").textContent = active ? "توقف " + fa(Math.floor(100 * checked / total)) + "٪" : "بررسی";
      btn.setAttribute("aria-label", active ? "توقف بررسی شبکه ها" : "بررسی شبکه ها");
      btn.title = active ? "توقف بررسی " + fa(checked) + " از " + fa(total) : "بررسی آدرس پخش حداکثر ۲۰۰ شبکه";
      btn.classList.toggle("is-busy", active);
    }

    function candidates() {
      return state.channels.filter(function (channel) {
        return !getStatus(channel.id) && probe.canProbe(channel);
      }).slice(0, SCAN_LIMIT);
    }

    function pump() {
      if (!active) return;
      clearTimeout(waitTimer);
      if (navigator.onLine === false) {
        stop();
        return;
      }
      if (!player.allowsBackgroundTraffic()) {
        waitTimer = setTimeout(pump, 3000);
        return;
      }
      var id = scanId;
      while (active && running < SCAN_CONCURRENCY && queue.length) {
        var channel = queue.shift();
        running += 1;
        probe.check(channel).then(function () {
          if (id !== scanId || !active) return;
          running -= 1;
          checked += 1;
          label();
          if (!queue.length && !running) finish();
          else pump();
        });
      }
    }

    function finish() {
      var ok = 0;
      var bad = 0;
      state.channels.forEach(function (channel) {
        var rank = rankOf(channel.id);
        if (rank === 0) ok += 1;
        else if (rank === 2) bad += 1;
      });
      active = false;
      label();
      resortKeepingFocus();
      toast(fa(ok) + " شبکه پاسخ داد · " + fa(bad) + " شبکه به انتهای فهرست رفت");
    }

    function stop() {
      if (!active) return;
      active = false;
      queue = [];
      clearTimeout(waitTimer);
      probe.abortAll();
      label();
    }

    function start() {
      if (active) {
        stop();
        resortKeepingFocus();
        return;
      }
      if (navigator.onLine === false) {
        toast("اینترنت وصل نیست");
        return;
      }
      queue = candidates();
      if (!queue.length) {
        toast("همه شبکه های این فهرست به تازگی بررسی شده اند");
        return;
      }
      if (navigator.connection && navigator.connection.saveData) {
        toast("حالت صرفه جویی داده روشن است؛ بررسی انجام نشد");
        return;
      }
      active = true;
      scanId += 1;
      checked = 0;
      running = 0;
      total = queue.length;
      label();
      // A playlist request is a few kilobytes; tell the user what this costs.
      toast("بررسی " + fa(total) + " شبکه · چند کیلوبایت برای هر منبع");
      pump();
    }

    return {
      start: start,
      stop: stop,
      active: function () {
        return active;
      },
      refresh: label,
    };
  })();

  // Re-order after the user asked for it, keeping the cursor on the same channel.
  function resortKeepingFocus() {
    var focusedId = state.view[list.getFocusIndex()] && state.view[list.getFocusIndex()].id;
    var hadFocus = list.hasFocus();
    state.channels = orderChannels(state.channels);
    applyView(false);
    var index = list.indexOfId(focusedId);
    if (index >= 0) {
      if (hadFocus) list.focus(index);
      else list.reset(index);
    }
    updateFoot(null);
  }

  // Player

  var video = $("video");
  var route = null;
  function routeText() {
    return route === "proxy" ? "پخش با پروکسی" : "پخش مستقیم";
  }

  function markRoute(value) {
    if (value === route) return;
    route = value;
    if (value && routes[state.current.id] !== value) {
      routes[state.current.id] = value;
      writeJson(ROUTES_KEY, routes);
    }
    document.body.setAttribute("data-route", value);
    if (state.current) list.refreshRow(state.current.id);
  }

  var player = (function () {
    var defaultTitle = document.title;
    var P = {
      token: 0,
      hls: null,
      channel: null,
      sources: [],
      si: 0,
      started: false,
      userPaused: false,
      pausedAt: 0,
      lastError: "",
      reconnects: 0,
      autoRetries: 0,
      mediaRecovered: false,
      levels: [],
      cap: -1,
      lastTime: 0,
      lastProgress: 0,
      smoothSince: 0,
      lowered: false,
      manifestOk: false,
      prompt: false,
      hiddenPause: false,
      timers: {},
    };

    if (/[?&]debug=1/.test(location.search)) window.mowjDebug = P; // inspect playback state on a TV

    function clearTimer(name) {
      if (P.timers[name]) {
        clearTimeout(P.timers[name]);
        P.timers[name] = null;
      }
    }

    function clearAllTimers() {
      Object.keys(P.timers).forEach(clearTimer);
    }

    function teardownMedia() {
      document.title = defaultTitle;
      markRoute("");
      P.smoothSince = 0;
      clearTimer("start");
      clearTimer("reconnect");
      if (P.hls) {
        try {
          P.hls.destroy();
        } catch (e) {
          /* ignore */
        }
        P.hls = null;
      }
      try {
        video.pause();
        video.removeAttribute("src");
        video.load();
      } catch (e) {
        /* some TV engines throw while a failed request is torn down */
      }
      P.levels = [];
      P.cap = -1;
      P.started = false;
      P.manifestOk = false;
      P.mediaRecovered = false;
    }

    /* ---------- status overlay ---------- */

    function showStatus(title, text, mode) {
      var box = $("status");
      $("statusTitle").textContent = title;
      $("statusText").textContent = text || "";
      var src = P.sources[P.si];
      box.classList.toggle("is-proxy", mode === "proxy" || Boolean(mode === "busy" && src && src.proxy));
      box.classList.toggle("is-loading", mode === "busy" || mode === "proxy");
      box.classList.toggle("is-error", mode === "error");
      setHidden($("statusActions"), mode !== "error" && mode !== "prompt");
      setHidden($("skipBtn"), mode === "prompt");
      $("retryBtn").querySelector("span").textContent = mode === "prompt" ? "پخش" : "تلاش دوباره";
      setHidden(box, false);
      setHidden($("idle"), true);
      if ((mode === "error" || mode === "prompt") && (fullscreen.active || document.activeElement === $("player"))) {
        $("retryBtn").focus();
      }
    }

    function hideStatus() {
      var hadFocus = $("status").contains(document.activeElement);
      setHidden($("status"), true);
      if (hadFocus) $("player").focus();
    }

    /* ---------- start / sources ---------- */

    function play(channel, isRetry) {
      P.token += 1;
      teardownMedia();
      clearAllTimers();
      probe.cancelDwell();
      probe.abort(channel.id);
      $("stage").classList.remove("waiting");
      if (!isRetry && $("player").getBoundingClientRect().top < 0) $("player").scrollIntoView();
      P.channel = channel;
      state.current = channel;
      P.sources = gem ? gem.plan(channel, SOURCE_LIMIT) : channel.sources.slice(0, SOURCE_LIMIT);
      P.si = 0;
      P.userPaused = false;
      P.prompt = false;
      P.lastError = "";
      P.reconnects = 0;
      P.lowered = false;
      if (!isRetry) P.autoRetries = 0;
      prefs.lastId = channel.id;
      savePrefs();
      ui.nowPlaying(channel);
      list.refreshAll();
      osd.show(channel, "در حال اتصال…");
      startSource();
    }

    function startSource() {
      var token = P.token;
      var source = P.sources[P.si];
      if (!source) {
        fail();
        return;
      }
      if (source.direct) source.counted = false;
      var connecting = source.proxy ? "در حال اتصال با پروکسی…" : "در حال اتصال…";
      ui.nowStatus(connecting, false);
      if (source.proxy) {
        showStatus(connecting, source.unstable ? "برای ادامه پخش کمی صبر کنید." : "لطفا چند لحظه صبر کنید.", "proxy");
      } else {
        showStatus(connecting, P.si ? "منبع جایگزین امتحان می شود" : P.channel.name, "busy");
      }
      clearTimer("start");
      var armStart = function () {
        P.timers.start = setTimeout(function () {
          if (token !== P.token || P.started) return;
          // Browsers hold back media in hidden pages; that is not the stream's fault.
          if (document.visibilityState === "hidden") {
            armStart();
            return;
          }
          if (gem && gem.wait(source, P.hls, P.manifestOk)) {
            armStart();
            return;
          }
          nextSource("timeout");
        }, source.grace ? 10000 : source.direct ? (P.manifestOk ? 6500 : 4500) : START_TIMEOUT_MS);
      };
      armStart();

      if (/\.mp4(?:$|[?#])/i.test(source.url)) {
        startNative(source, token);
        return;
      }
      if (!window.MediaSource && !window.ManagedMediaSource && !window.WebKitMediaSource && canPlayNative()) {
        startNative(source, token);
        return;
      }
      hlsReady(function (Hls) {
        if (token !== P.token) return;
        if (Hls && Hls.isSupported()) startHls(Hls, source, token);
        else if (canPlayNative()) startNative(source, token);
        else nextSource("unsupported");
      });
    }

    function canPlayNative() {
      return Boolean(video.canPlayType("application/vnd.apple.mpegurl") || video.canPlayType("application/x-mpegURL"));
    }

    function hlsConfig() {
      var lean = navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 2;
      var manifestRetries = P.si + 1 < P.sources.length ? 0 : 1;
      var retry = function (n, delay, max) {
        return { maxNumRetry: n, retryDelayMs: delay, maxRetryDelayMs: max, backoff: "exponential" };
      };
      return {
        enableWorker: true,
        lowLatencyMode: false,
        startLevel: -1,
        capLevelToPlayerSize: false,
        capLevelOnFPSDrop: true,
        testBandwidth: true,
        abrEwmaDefaultEstimate: 500000,   // assume a slow link until measured
        abrBandWidthFactor: 0.8,
        abrBandWidthUpFactor: 0.6,        // climb quality cautiously
        maxBufferLength: lean ? 20 : 30,
        maxMaxBufferLength: lean ? 26 : 40,
        maxBufferSize: (lean ? 16 : 30) * 1000 * 1000,
        backBufferLength: lean ? 4 : 10,
        liveSyncDurationCount: 4,         // a little further from the live edge = fewer stalls
        liveMaxLatencyDurationCount: 12,
        maxLiveSyncPlaybackRate: 1,
        manifestLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: 10000,
            maxLoadTimeMs: 15000,
            timeoutRetry: retry(manifestRetries, 0, 0),
            errorRetry: retry(manifestRetries, 1500, 4000),
          },
        },
        playlistLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: 10000,
            maxLoadTimeMs: 15000,
            timeoutRetry: retry(2, 1000, 8000),
            errorRetry: retry(2, 1000, 8000),
          },
        },
        fragLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: 10000,
            maxLoadTimeMs: 40000,
            timeoutRetry: retry(4, 1000, 8000),
            errorRetry: retry(6, 1000, 8000),
          },
        },
      };
    }

    function startHls(Hls, source, token) {
      var hls = new Hls(hlsConfig());
      P.hls = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, function () {
        if (token !== P.token) return;
        P.manifestOk = true;
        setupLevels();
        requestPlay(token);
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, function (evt, data) {
        if (token !== P.token) return;
        ui.levelBadge(hls.levels[data.level]);
      });
      hls.on(Hls.Events.ERROR, function (evt, data) {
        if (token !== P.token) return;
        onHlsError(Hls, data);
      });
      hls.loadSource(source.url);
      hls.attachMedia(video);
    }

    function startNative(source, token) {
      P.levels = [];
      ui.qualityState(null);
      video.src = source.url;
      requestPlay(token);
    }

    function requestPlay(token) {
      var promise;
      try {
        promise = video.play();
      } catch (e) {
        promise = null;
      }
      if (promise && promise.catch) {
        promise.catch(function (error) {
          if (token !== P.token || P.userPaused) return;
          if (error && error.name === "NotAllowedError") {
            clearTimer("start");
            P.prompt = true;
            showStatus("برای شروع پخش OK را بزن", "مرورگر پخش خودکار صدا را متوقف کرد", "prompt");
          }
        });
      }
    }

    function errorKind(data) {
      var code = data.response && data.response.code;
      if (code >= 400) return "http-" + code;
      if (/TimeOut/i.test(data.details || "")) return "timeout";
      if (data.type === "mediaError") return "media";
      // A browser cannot distinguish blocked cross-origin reads from network failures.
      if (P.manifestOk && /levelLoad|fragLoad|keyLoad/i.test(data.details || "")) return "segment";
      return "network";
    }

    function onHlsError(Hls, data) {
      if (!data.fatal) return;
      var kind = errorKind(data);
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !P.mediaRecovered) {
        P.mediaRecovered = true;
        try {
          P.hls.recoverMediaError();
          return;
        } catch (e) {
          /* fall through */
        }
      }
      if (!P.started) {
        nextSource(kind);
        return;
      }
      reconnect(kind);
    }

    function nextSource(kind) {
      if (P.userPaused || navigator.onLine === false) return;
      if (gem && !P.started) gem.interrupt(P, now(), true);
      P.reconnects = 0;
      P.lastError = kind;
      P.token += 1; // ignore late callbacks from the previous source
      teardownMedia();
      P.si += 1;
      if (P.si < P.sources.length) startSource();
      else fail();
    }

    function failureText(kind) {
      if (/^http-40[34]|^http-410/.test(kind) && kind !== "http-403") {
        return "لینک پخش در منبع حذف شده یا تغییر کرده است.";
      }
      if (kind === "http-401" || kind === "http-403") {
        return "سرور پخش اجازه نمی دهد؛ احتمالا محدودیت منطقه ای یا نیاز به اشتراک.";
      }
      if (/^http-5/.test(kind)) return "سرور پخش موقتا از کار افتاده است.";
      if (kind === "http-429") return "سرور پخش موقتا درخواست ها را محدود کرده است.";
      if (kind === "timeout") return "پاسخ سرور خیلی کند بود.";
      if (kind === "segment") return "فهرست پخش باز شد، اما دریافت ویدیو ناموفق بود. ممکن است مشکل از ارتباط یا مجوز پخش باشد.";
      if (kind === "media" || kind === "unsupported") return "فرمت تصویر این شبکه با این مرورگر سازگار نیست.";
      return "سرور پاسخ نداد یا پخش در مرورگر را مجاز نکرده است.";
    }

    function fail() {
      var kind = P.lastError || "network";
      var transient = kind === "segment" || kind === "timeout" || kind === "network" || kind === "http-429" || /^http-5/.test(kind);
      clearAllTimers();
      teardownMedia();
      ui.setPlaying(false);
      if (navigator.onLine === false) {
        showStatus("اینترنت قطع است", "پس از وصل شدن، پخش خودکار ادامه پیدا می کند", "error");
        return;
      }
      setStatus(P.channel.id, transient ? 3 : 2);
      ui.nowStatus("پخش نشد", true);
      if (transient && P.autoRetries < AUTO_RETRY_DELAYS.length) {
        var delay = AUTO_RETRY_DELAYS[P.autoRetries];
        P.autoRetries += 1;
        var token = P.token;
        showStatus(
          "این شبکه الان پخش نمی شود",
          failureText(kind) + " تلاش خودکار تا " + fa(Math.round(delay / 1000)) + " ثانیه دیگر…",
          "error",
        );
        P.timers.autoRetry = setTimeout(function () {
          if (token === P.token && !P.userPaused) play(P.channel, true);
        }, delay);
        return;
      }
      showStatus("این شبکه الان پخش نمی شود", failureText(kind), "error");
    }

    function reconnect(kind) {
      if (P.timers.reconnect || P.userPaused || P.prompt || navigator.onLine === false) return;
      if (gem && !video.seeking && gem.interrupt(P, now())) return nextSource(kind);
      if (P.si + 1 < P.sources.length && (P.reconnects >= 1 || /^http-40[134]$/.test(kind))) {
        nextSource(kind);
        return;
      }
      if (P.reconnects >= RECONNECT_DELAYS.length) {
        P.lastError = kind;
        fail();
        return;
      }
      var delay = RECONNECT_DELAYS[P.reconnects];
      P.reconnects += 1;
      P.token += 1;
      var token = P.token;
      var title = P.sources[P.si].proxy ? "در حال اتصال دوباره با پروکسی…" : "در حال اتصال دوباره…";
      ui.nowStatus(title, false);
      showStatus(title, "برای ادامه پخش کمی صبر کنید.", "busy");
      teardownMedia();
      P.timers.reconnect = setTimeout(function () {
        P.timers.reconnect = null;
        if (token !== P.token || P.userPaused) return;
        startSource();
      }, delay);
    }

    /* ---------- quality ---------- */

    function levelScore(level) {
      return (level.height || 0) * 10000000 + (level.bitrate || 0);
    }

    function heightOf(level) {
      if (level.height) return level.height;
      // No RESOLUTION attribute: estimate from bitrate.
      var br = level.bitrate || 0;
      if (!br) return 0; // a bare media playlist: the real size is only known once video arrives
      return br <= 600000 ? 240 : br <= 1100000 ? 360 : br <= 1600000 ? 480 : br <= 3200000 ? 720 : 1080;
    }

    function pickCap(limit) {
      var best = -1;
      var lowest = -1;
      P.levels.forEach(function (level, index) {
        if (lowest < 0 || levelScore(level) < levelScore(P.levels[lowest])) lowest = index;
        if (heightOf(level) <= limit && (best < 0 || levelScore(level) > levelScore(P.levels[best]))) best = index;
      });
      return best >= 0 ? best : lowest;
    }

    function currentLimit() {
      return prefs.quality === "auto" ? AUTO_MAX_HEIGHT : Number(prefs.quality);
    }

    function setupLevels() {
      var hls = P.hls;
      P.levels = (hls.levels || []).slice();
      if (!P.levels.length) {
        ui.qualityState(null);
        return;
      }
      applyQuality(true);
    }

    function applyQuality(initial) {
      var hls = P.hls;
      if (!hls || !P.levels.length) return;
      var limit = currentLimit();
      var cap = pickCap(limit);
      var manual = prefs.quality !== "auto";
      P.cap = cap;
      P.lowered = false;
      if (P.levels.length > 1) {
        if (manual) {
          // An explicit choice is honoured as a fixed rendition, not just a ceiling.
          hls.autoLevelCapping = -1;
          if (initial) {
            hls.startLevel = cap;
            hls.loadLevel = cap;
          } else {
            hls.nextLevel = cap;
          }
        } else {
          hls.autoLevelCapping = cap;
          if (initial) {
            // Start one step lower on a fresh connection and let ABR climb to the cap.
            var start = cap;
            var lower = pickCap(360);
            if (lower >= 0 && levelScore(P.levels[lower]) < levelScore(P.levels[cap])) start = lower;
            hls.startLevel = start;
          } else {
            hls.nextLevel = -1; // back to automatic switching
            try {
              hls.nextAutoLevel = Math.min(cap, Math.max(0, hls.currentLevel));
            } catch (e) {
              /* older hls.js */
            }
          }
        }
      }
      var minHeight = heightOf(P.levels[pickCap(0)]);
      ui.qualityState({
        levels: P.levels,
        cap: cap,
        onlyHigh: minHeight > limit,
        minHeight: minHeight,
      });
    }

    function lowerQualityForStall() {
      if (prefs.quality !== "auto" || !P.hls || P.levels.length < 2 || P.cap < 0) return;
      var capScore = levelScore(P.levels[P.cap]);
      var next = -1;
      P.levels.forEach(function (level, index) {
        var score = levelScore(level);
        if (score < capScore && (next < 0 || score > levelScore(P.levels[next]))) next = index;
      });
      if (next < 0) return;
      P.cap = next;
      P.lowered = true;
      P.hls.autoLevelCapping = next;
      try {
        P.hls.nextAutoLevel = next;
      } catch (e) {
        /* ignore */
      }
      ui.qualityState({ levels: P.levels, cap: next, onlyHigh: false, lowered: true });
      toast("اینترنت کند است؛ کیفیت موقتا به " + heightOf(P.levels[next]) + "p کاهش یافت", 3500);
    }

    /* ---------- watchdog (progress / stalls) ---------- */

    function watchdog() {
      if (!P.channel || P.userPaused || !P.started || P.prompt || navigator.onLine === false) return;
      var t = video.currentTime;
      if (Math.abs(t - P.lastTime) > 0.05) {
        if (P.sources[P.si].counted) P.sources[P.si].counted = false;
        P.lastTime = t;
        P.lastProgress = now();
        if (!P.smoothSince) P.smoothSince = now();
        if (now() - P.smoothSince > 60000) P.reconnects = 0;
        if (!$("status").classList.contains("is-hidden") && !P.timers.reconnect) hideStatus();
        return;
      }
      P.smoothSince = 0;
      var stuck = now() - P.lastProgress;
      if (video.paused && !video.ended && stuck > 2000) requestPlay(P.token);
      if (stuck > STALL_SPINNER_MS && !P.timers.reconnect) {
        if (gem && !video.seeking && gem.interrupt(P, now())) return nextSource("timeout");
        showStatus("در حال بارگیری…", "اینترنت کند است. کمی صبر کن", "busy");
      }
      if (stuck > STALL_LOWER_MS && !P.lowered) lowerQualityForStall();
      if (stuck > STALL_RECONNECT_MS) reconnect("timeout");
    }

    setInterval(watchdog, 1000);

    video.addEventListener("playing", function () {
      if (!P.channel || P.userPaused || !P.sources[P.si] || P.timers.reconnect) return;
      markRoute(P.sources[P.si].proxy ? "proxy" : "direct");
      clearTimer("start");
      clearTimer("autoRetry");
      P.prompt = false;
      if (!P.started) {
        P.started = true;
        document.title = displayName(P.channel) || defaultTitle;
        recent = [favoriteRecord(P.channel)].concat(recent.filter(function (c) {return c.id !== P.channel.id;})).slice(0,30);
        writeJson("mowj-tv-recent", recent);
        P.autoRetries = 0;
        var at = P.channel.sources.indexOf(P.sources[P.si]);
        if (at > 0) P.channel.sources.unshift(P.channel.sources.splice(at, 1)[0]);
        setStatus(P.channel.id, 1);
        osd.show(P.channel, ui.qualitySummary());
      }
      P.lastProgress = now();
      P.lastTime = video.currentTime;
      hideStatus();
      ui.setPlaying(true);
      ui.nowStatus(routeText(), false);
    });

    video.addEventListener("pause", function () {
      ui.setPlaying(false);
    });

    video.addEventListener("resize", function () {
      if (P.channel && video.videoHeight) ui.levelBadge(currentLevelObj());
    });

    video.addEventListener("error", function () {
      if (P.hls || !P.channel || !video.getAttribute("src")) return;
      // Native HLS path (no hls.js): move on to the next source.
      if (!P.started) nextSource("media");
      else reconnect("network");
    });

    function currentLevelObj() {
      return P.hls && P.hls.currentLevel >= 0 ? P.levels[P.hls.currentLevel] : null;
    }

    /* ---------- public controls ---------- */

    function togglePause() {
      if (!P.channel) {
        list.activate(list.getFocusIndex());
        return;
      }
      if (P.prompt) {
        P.prompt = false;
        requestPlay(P.token);
        return;
      }
      if (!P.started && !P.userPaused) {
        if (P.timers.start || P.timers.reconnect) return; // still connecting
        play(P.channel, true); // a failure is on screen: OK retries
        return;
      }
      if (P.userPaused) resume();
      else pause();
    }

    function pause() {
      if (!P.channel) return;
      P.userPaused = true;
      P.pausedAt = now();
      clearTimer("reconnect");
      video.pause();
      // Stop downloading while paused: this is live TV, the buffer would only go stale.
      if (P.hls) P.hls.stopLoad();
      markRoute("");
      ui.nowStatus("مکث", false);
    }

    function resume() {
      if (!P.channel) return;
      var pausedFor = now() - P.pausedAt;
      P.userPaused = false;
      if (!P.started || !P.hls || pausedFor > 30000) {
        play(P.channel, true); // jump back to the live edge
        return;
      }
      P.hls.startLoad(-1);
      P.lastProgress = now();
      requestPlay(P.token);
    }

    function stop() {
      P.token += 1;
      clearAllTimers();
      teardownMedia();
      P.userPaused = true;
      ui.nowStatus("پخش متوقف شد", false);
      ui.setPlaying(false);
    }

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") {
        if (P.channel && !P.userPaused) {
          P.hiddenPause = true;
          pause();
        }
      } else if (P.hiddenPause) {
        P.hiddenPause = false;
        resume();
      }
    });

    window.addEventListener("offline", function () {
      if (P.channel && !P.userPaused) showStatus("اینترنت قطع شد", "پس از وصل شدن، پخش خودکار ادامه پیدا می کند", "busy");
    });

    window.addEventListener("online", function () {
      if (P.channel && !P.userPaused) play(P.channel, true);
    });

    $("retryBtn").addEventListener("click", function () {
      if (!P.channel) return;
      if (P.prompt) {
        P.prompt = false;
        requestPlay(P.token);
      } else if (P.userPaused) {
        resume();
      } else {
        play(P.channel, true);
      }
    });

    $("skipBtn").addEventListener("click", function () {
      switchChannel(1);
    });

    return {
      play: play,
      stop: stop,
      togglePause: togglePause,
      isActive: function () {
        return Boolean(P.channel && (P.started || P.timers.start || P.timers.reconnect));
      },
      // Really playing: started, not paused by the user, not reconnecting or failed.
      isPlayingNow: function () {
        return Boolean(P.channel && P.started && !P.userPaused && !P.timers.reconnect &&
          !video.paused && !video.ended);
      },
      isPaused: function () {
        return P.userPaused;
      },
      setQuality: function (value) {
        prefs.quality = value;
        savePrefs();
        applyQuality(false);
        toast(value === "auto" ? "کیفیت خودکار (تا ۴۸۰p) — کم مصرف" : "کیفیت تا " + value + "p تنظیم و ذخیره شد");
      },
      levels: function () {
        return P.hls ? P.levels : [];
      },
      currentLevel: currentLevelObj,
      heightOf: heightOf,
      allowsBackgroundTraffic: function () {
        if (navigator.onLine === false) return false;
        var connection = navigator.connection;
        if (connection && connection.saveData) return false;
        if (!P.channel || P.userPaused) return true;
        if (!P.started) return false;
        // Only when playback has a comfortable buffer.
        try {
          var b = video.buffered;
          for (var i = 0; i < b.length; i += 1) {
            if (b.start(i) <= video.currentTime && b.end(i) >= video.currentTime) {
              return b.end(i) - video.currentTime > 10;
            }
          }
        } catch (e) {
          return false;
        }
        return false;
      },
    };
  })();

  var hlsWaiters = null;
  function hlsReady(callback) {
    if (window.Hls) {
      callback(window.Hls);
      return;
    }
    if (hlsWaiters) {
      hlsWaiters.push(callback);
      return;
    }
    hlsWaiters = [callback];
    var settled = false;
    function flush() {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      var waiters = hlsWaiters;
      hlsWaiters = null;
      waiters.forEach(function (fn) {
        fn(window.Hls || null);
      });
    }
    function request(retry) {
      var script = document.createElement("script");
      script.src = HLS_URL + (retry ? "&retry=1" : "");
      script.onload = flush;
      script.onerror = function () {
        if (settled || retry) flush();
        else request(true);
      };
      document.head.appendChild(script);
    }
    var timeout = setTimeout(flush, 15000);
    request(false);
  }

  // UI pieces: now playing, quality, OSD, fullscreen, menus

  var ui = (function () {
    var qualityInfo = null;

    function shownHeight(level) {
      return (level && player.heightOf(level)) || video.videoHeight || 0;
    }

    function nowPlaying(channel) {
      $("nowName").textContent = displayName(channel);
      paintLogo($("nowLogo"), channel);
      $("nowBadge").textContent = "";
      updateFavorite();
    }

    function nowStatus(text, bad) {
      var channel = state.current;
      if (!channel) return;
      var parts = [text];
      if (channel.group) parts.push(channel.group);
      $("nowMeta").textContent = parts.join(" · ");
      $("nowMeta").style.color = bad ? "var(--bad)" : "";
    }

    function setPlaying(playing) {
      setIcon($("playUse"), playing ? "i-pause" : "i-play");
    }

    function updateFavorite() {
      var fav = state.current && isFavorite(state.current.id);
      setIcon($("favUse"), fav ? "i-star-fill" : "i-star");
      $("favBtn").classList.toggle("is-on", Boolean(fav));
      $("favBtn").setAttribute("aria-label", fav ? "حذف از محبوب ها" : "افزودن به محبوب ها");
    }

    function qualityState(info) {
      qualityInfo = info;
      var label = prefs.quality === "auto" ? "خودکار" : prefs.quality + "p";
      if (info && info.levels && info.levels.length === 1) {
        var single = shownHeight(info.levels[0]);
        label = single ? single + "p" : "ثابت";
      }
      $("qualityLabel").textContent = fa(label);
      var badge = $("nowBadge");
      badge.classList.toggle("is-warn", Boolean(info && info.onlyHigh));
      if (!info) {
        badge.textContent = "";
      } else if (info.onlyHigh) {
        badge.textContent = "فقط " + info.minHeight + "p · پرمصرف";
      }
    }

    function levelBadge(level) {
      if (qualityInfo && qualityInfo.onlyHigh) return;
      var height = shownHeight(level);
      if (!height) return;
      var mbps = level && level.bitrate ? " · " + (Math.round(level.bitrate / 100000) / 10) + "Mb" : "";
      var single = qualityInfo && qualityInfo.levels && qualityInfo.levels.length === 1;
      var badge = $("nowBadge");
      badge.classList.toggle("is-warn", Boolean(single && height > AUTO_MAX_HEIGHT));
      badge.textContent = fa(single && height > AUTO_MAX_HEIGHT ? "فقط " + height + "p · پرمصرف" : height + "p" + mbps);
      if (single) $("qualityLabel").textContent = fa(height + "p");
    }

    function qualitySummary() {
      var height = shownHeight(player.currentLevel());
      return (height ? height + "p · " : "") + (route === "proxy" ? "پروکسی" : route ? "مستقیم" : "زنده");
    }

    return {
      nowPlaying: nowPlaying,
      nowStatus: nowStatus,
      setPlaying: setPlaying,
      updateFavorite: updateFavorite,
      qualityState: qualityState,
      levelBadge: levelBadge,
      qualitySummary: qualitySummary,
    };
  })();

  var osd = (function () {
    var timer = null;
    return {
      show: function (channel, meta) {
        clearTimeout(timer);
        $("osdNum").textContent = fa(channel.num || "");
        paintLogo($("osdLogo"), channel);
        $("osdName").textContent = displayName(channel);
        $("osdMeta").textContent = meta || "";
        setHidden($("osd"), false);
        if (fullscreen.active) fullscreen.showUi();
        timer = setTimeout(function () {
          setHidden($("osd"), true);
        }, 3500);
      },
    };
  })();

  /* ---------- Back-key layers (fullscreen, menus, dialogs) ---------- */

  var layers = (function () {
    var stack = [];
    var ignorePops = 0;

    function open(name, close) {
      stack.push({ name: name, close: close });
      try {
        history.pushState({ mowj: stack.length }, "");
      } catch (e) {
        /* history may be unavailable in some embedded browsers */
      }
    }

    function closeTop(fromPop) {
      var layer = stack.pop();
      if (!layer) return false;
      layer.close();
      if (!fromPop) {
        ignorePops += 1;
        try {
          history.back();
        } catch (e) {
          ignorePops -= 1;
        }
      }
      return true;
    }

    function close(name) {
      for (var i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].name === name) {
          while (stack.length > i) closeTop(false);
          return true;
        }
      }
      return false;
    }

    window.addEventListener("popstate", function () {
      if (ignorePops > 0) {
        ignorePops -= 1;
        return;
      }
      closeTop(true);
    });

    return {
      open: open,
      close: close,
      closeTop: closeTop,
      top: function () {
        return stack.length ? stack[stack.length - 1].name : "";
      },
      has: function (name) {
        for (var i = 0; i < stack.length; i += 1) if (stack[i].name === name) return true;
        return false;
      },
    };
  })();

  /* ---------- Fullscreen ---------- */

  var fullscreen = (function () {
    var api = { active: false };
    var uiTimer = null;
    var app = document.body;
    var display = window.MowjScreen(api, video, $);

    api.showUi = function () {
      if (!api.active) return;
      app.classList.add("show-ui");
      clearTimeout(uiTimer);
      uiTimer = setTimeout(function () {
        if ($("bar").contains(document.activeElement)) $("player").focus();
        app.classList.remove("show-ui");
      }, 4000);
    };

    function doExit() {
      api.active = false;
      clearTimeout(uiTimer);
      app.classList.remove("is-full");
      app.classList.remove("show-ui");
      display.exit();
      if (api.phone) $("player").focus();
      else list.focusCurrent();
      autoFull.arm(); // a new full idle period, never straight back into fullscreen
    }

    api.enter = function (automatic) {
      if (api.active) return;
      api.active = true;
      app.classList.add("is-full");
      layers.open("full", doExit);
      $("player").focus();
      display.enter(automatic === true);
      api.showUi();
      if (state.current) osd.show(state.current, ui.qualitySummary());
    };

    api.exit = function () {
      if (api.active) layers.close("full");
    };

    api.toggle = function () {
      if (api.active) api.exit();
      else api.enter();
    };

    $("player").addEventListener("mousemove", api.showUi);
    $("player").addEventListener("touchstart", api.showUi);
    $("player").addEventListener("dblclick", function (event) {
      if (event.target === video || event.target === $("player")) api.toggle();
    });
    return api;
  })();

  // Idle fullscreen for TVs and desktops.
  var autoFull = (function () {
    var idle = window.MowjIdle ? window.MowjIdle({
      delay: AUTO_FULLSCREEN_MS,
      eligible: function () {
        return player.isPlayingNow() && !fullscreen.active && !layers.top() && !fullscreen.phone &&
          document.visibilityState !== "hidden";
      },
      fire: function () {
        fullscreen.enter();
      },
    }) : { arm: function () {}, cancel: function () {} };

    var lastMove = 0;
    function onInput() {
      idle.arm();
    }
    function onMove() {
      // Pointer movement arrives in bursts; re-arming twice a second is plenty.
      if (now() - lastMove < 500) return;
      lastMove = now();
      idle.arm();
    }

    ["keydown", "mousedown", "click", "wheel", "touchstart", "focusin"].forEach(function (type) {
      document.addEventListener(type, onInput, true);
    });
    ["mousemove", "pointermove"].forEach(function (type) {
      document.addEventListener(type, onMove, true);
    });
    video.addEventListener("playing", onInput);
    ["pause", "ended", "error", "emptied"].forEach(function (type) {
      video.addEventListener(type, function () {
        idle.cancel();
      });
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") idle.cancel();
      else idle.arm();
    });

    return idle;
  })();

  /* ---------- Quality menu ---------- */

  var qualityMenu = (function () {
    var menu = $("qualityMenu");
    var returnFocus = null;

    function item(label, value, detail, selected) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "menu-item" + (selected ? " is-selected" : "");
      button.setAttribute("role", "menuitemradio");
      button.setAttribute("aria-checked", selected ? "true" : "false");
      button.setAttribute("data-nav", "");
      var span = document.createElement("span");
      span.textContent = label;
      button.appendChild(span);
      if (detail) {
        var small = document.createElement("small");
        small.textContent = detail;
        button.appendChild(small);
      }
      button.addEventListener("click", function () {
        layers.close("menu");
        player.setQuality(value);
      });
      return button;
    }

    function build() {
      menu.textContent = "";
      var title = document.createElement("div");
      title.className = "menu-title";
      menu.appendChild(title);
      var levels = player.levels();
      if (!levels.length) {
        title.textContent = state.current
          ? "این منبع انتخاب کیفیت ندارد (کیفیت ثابت)"
          : "کیفیت پیش فرض: خودکار تا ۴۸۰p";
      } else if (levels.length === 1) {
        title.textContent = "این شبکه فقط یک کیفیت دارد";
      } else {
        title.textContent = "کیفیت تصویر · انتخابت ذخیره می شود";
      }
      menu.appendChild(item("خودکار · کم مصرف (تا ۴۸۰p)", "auto", "", prefs.quality === "auto"));
      var heights = [];
      levels.forEach(function (level) {
        var h = player.heightOf(level);
        if (h && heights.indexOf(h) === -1) heights.push(h);
      });
      if (!levels.length || (levels.length > 1 && !heights.length)) heights = [360, 480, 720, 1080];
      heights.sort(function (a, b) {
        return b - a;
      });
      heights.forEach(function (h) {
        var detail = h > 480 ? "مصرف بیشتر" : "";
        levels.forEach(function (level) {
          if (player.heightOf(level) === h && level.bitrate && !detail) {
            detail = (Math.round(level.bitrate / 100000) / 10) + " Mbps";
          }
        });
        menu.appendChild(item(h + "p", String(h), detail, String(prefs.quality) === String(h)));
      });
    }

    function position(anchor) {
      var rect = anchor.getBoundingClientRect();
      setHidden(menu, false);
      var height = menu.offsetHeight;
      var width = menu.offsetWidth;
      var top = rect.top - height - 8;
      if (top < 8) top = Math.min(window.innerHeight - height - 8, rect.bottom + 8);
      var left = rect.left + rect.width / 2 - width / 2;
      left = Math.max(8, Math.min(window.innerWidth - width - 8, left));
      menu.style.top = Math.max(8, top) + "px";
      menu.style.left = left + "px";
    }

    function close() {
      setHidden(menu, true);
      if (returnFocus) returnFocus.focus();
    }

    return {
      open: function (anchor) {
        returnFocus = anchor;
        build();
        position(anchor);
        layers.open("menu", close);
        var selected = menu.querySelector(".is-selected") || menu.querySelector(".menu-item");
        if (selected) selected.focus();
      },
      el: menu,
    };
  })();

  /* ---------- Help ---------- */

  function openHelp(info) {
    var details = info === true;
    $("helpTitle").textContent = details ? "اطلاعات فهرست" : "راهنمای ریموت";
    setHidden($("helpModal").querySelector(".keys"),details);
    setHidden($("listFootText"),!details);
    var returnFocus = document.activeElement;
    setHidden($("helpModal"), false);
    layers.open("help", function () {
      setHidden($("helpModal"), true);
      if (returnFocus && returnFocus.focus) returnFocus.focus();
    });
    $("helpClose").focus();
  }

  /* ---------- Sleep timer ---------- */

  var sleepTimer = null;
  function updateSleepLabel() {
    var left = prefs.sleepUntil - now();
    var on = left > 0;
    $("sleepLabel").textContent = on ? fa(Math.ceil(left / 60000)) + "′" : "";
    $("sleepBtn").classList.toggle("is-on", on);
  }

  function scheduleSleep() {
    clearTimeout(sleepTimer);
    var left = prefs.sleepUntil - now();
    if (left <= 0) {
      prefs.sleepUntil = 0;
      updateSleepLabel();
      return;
    }
    sleepTimer = setTimeout(function () {
      prefs.sleepUntil = 0;
      savePrefs();
      player.stop();
      fullscreen.exit();
      updateSleepLabel();
      toast("تایمر خواب: پخش متوقف شد", 6000);
    }, left);
    updateSleepLabel();
  }

  function cycleSleep() {
    var left = Math.ceil((prefs.sleepUntil - now()) / 60000);
    var next = left <= 0 ? 30 : left <= 30 ? 60 : left <= 60 ? 90 : 0;
    prefs.sleepUntil = next ? now() + next * 60000 : 0;
    savePrefs();
    scheduleSleep();
    toast(next ? "پخش تا " + fa(next) + " دقیقه دیگر متوقف می شود" : "تایمر خواب خاموش شد");
  }

  /* ---------- Clock ---------- */

  var clockFormat = null;
  try {
    clockFormat = new Intl.DateTimeFormat("fa-IR", {
      timeZone: "Asia/Tehran",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch (e) {
    clockFormat = null;
  }

  function updateClock() {
    var d = new Date();
    var text = clockFormat
      ? clockFormat.format(d)
      : fa(("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2));
    $("clock").textContent = text;
    $("osdClock").textContent = text;
    updateSleepLabel();
  }

  // Volume

  function syncVolume() {
    var muted = video.muted || video.volume === 0;
    setIcon($("muteUse"), muted ? "i-mute" : "i-vol");
    $("volVal").textContent = muted ? "" : fa(Math.round(video.volume * 100));
  }

  function setVolume(value) {
    video.volume = Math.max(0, Math.min(1, Math.round(value * 10) / 10));
    video.muted = video.volume === 0;
    prefs.volume = video.volume;
    prefs.muted = video.muted;
    savePrefs();
    syncVolume();
    toast("صدا " + fa(Math.round(video.volume * 100)) + "٪", 1200);
  }

  function toggleMute() {
    if (video.muted || video.volume === 0) {
      if (video.volume === 0) video.volume = 0.5;
      video.muted = false;
    } else {
      video.muted = true;
    }
    prefs.muted = video.muted;
    prefs.volume = video.volume;
    savePrefs();
    syncVolume();
  }

  // Categories, search and loading

  /* ---------------- *
   * Category sidebar: headings with their categories, paged like the
   * channel list when they do not all fit (never scrolled).
   * ---------------- */

  var MOBILE_QUERY = "(max-width: 820px), (orientation: portrait) and (max-width: 1100px), (max-width: 980px) and (max-height: 540px)";

  function groupOf(cat) {
    return (cat && cat.group) || "persian";
  }

  var catbar = (function () {
    var nav = $("cats");
    var box = $("catList");
    var entries = [];   // { head: group } or { cat: category }
    var pages = [];     // [first, last] entry indexes
    var page = 0;
    var heights = null;

    function stacked() {
      return !(window.matchMedia && window.matchMedia(MOBILE_QUERY).matches);
    }

    function buildEntries() {
      entries = [];
      GROUP_ORDER.forEach(function (group) {
        entries.push({ head: group });
        CATEGORIES.forEach(function (cat) {
          if (cat.favorites || cat.recent) return;
          if (groupOf(cat) === group) entries.push({ cat: cat });
        });
      });
    }

    function makeHead(group) {
      var head = document.createElement("div");
      head.className = "cat-head";
      head.setAttribute("aria-hidden", "true");
      head.textContent = CATEGORY_GROUPS[group];
      return head;
    }

    function makeItem(cat, index) {
      var item = document.createElement("button");
      item.type = "button";
      item.className = "cat-item" + (state.cat && state.cat.key === cat.key ? " is-active" : "");
      item.setAttribute("data-nav", "");
      item.setAttribute("data-cat", cat.key);
      item.setAttribute("data-e", String(index));
      item.setAttribute("aria-label", CATEGORY_GROUPS[groupOf(cat)] + ": " + cat.title);
      if (cat.icon) {
        var icon = document.createElementNS(SVG_NS, "svg");
        icon.setAttribute("class", "cat-icon" + (cat.favorites ? " is-star" : ""));
        icon.setAttribute("aria-hidden", "true");
        var use = document.createElementNS(SVG_NS, "use");
        use.setAttributeNS(XLINK, "xlink:href", "#i-" + (cat.icon === "star" ? "star-fill" : cat.icon));
        icon.appendChild(use);
        item.appendChild(icon);
      }
      var label = document.createElement("span");
      label.className = "cat-label";
      label.textContent = cat.title;
      item.appendChild(label);
      if (cat.note) {
        var small = document.createElement("small");
        small.textContent = cat.note;
        item.appendChild(small);
      }
      item.addEventListener("click", function () {
        loadCategory(cat.key, false);
      });
      return item;
    }

    function measure() {
      box.textContent = "";
      var head = makeHead("persian");
      var item = makeItem(CATEGORIES[1], 0);
      box.appendChild(head);
      box.appendChild(item);
      var hs = getComputedStyle(head);
      var is = getComputedStyle(item);
      heights = {
        head: head.offsetHeight + parseFloat(hs.marginTop) + parseFloat(hs.marginBottom),
        item: item.offsetHeight + parseFloat(is.marginTop) + parseFloat(is.marginBottom),
      };
      box.textContent = "";
    }

    // Greedy pages by height; a heading never ends a page.
    function paginate() {
      pages = [];
      if (!stacked()) {
        pages.push([0, entries.length - 1]);
        return;
      }
      if (!heights) measure();
      // Everything on one page when it fits without the page buttons (the usual case).
      setHidden($("catPager"), true);
      var total = 0;
      for (var k = 0; k < entries.length; k += 1) total += entries[k].head ? heights.head : heights.item;
      if (total <= box.clientHeight) {
        pages.push([0, entries.length - 1]);
        return;
      }
      setHidden($("catPager"), false);
      var room = box.clientHeight || 600;
      var start = 0;
      var used = 0;
      for (var i = 0; i < entries.length; i += 1) {
        var h = entries[i].head ? heights.head : heights.item;
        if (used + h > room && i > start) {
          var end = i - 1;
          if (entries[end].head && end > start) end -= 1;
          pages.push([start, end]);
          start = end + 1;
          // A page that starts inside a group repeats the group heading.
          used = entries[start].cat ? heights.head : 0;
          for (var j = start; j <= i; j += 1) used += entries[j].head ? heights.head : heights.item;
          continue;
        }
        used += h;
      }
      pages.push([start, entries.length - 1]);
    }

    function pageOfEntry(index) {
      for (var p = 0; p < pages.length; p += 1) {
        if (index >= pages[p][0] && index <= pages[p][1]) return p;
      }
      return 0;
    }

    function entryOfCat(key) {
      for (var i = 0; i < entries.length; i += 1) {
        if (entries[i].cat && entries[i].cat.key === key) return i;
      }
      return -1;
    }

    function draw() {
      box.textContent = "";
      var range = pages[page] || [0, -1];
      if (entries[range[0]] && entries[range[0]].cat) box.appendChild(makeHead(groupOf(entries[range[0]].cat)));
      for (var i = range[0]; i <= range[1]; i += 1) {
        box.appendChild(entries[i].head ? makeHead(entries[i].head) : makeItem(entries[i].cat, i));
      }
      setHidden($("catPager"), pages.length < 2);
      $("catPrev").classList.toggle("is-off", page === 0);
      $("catNext").classList.toggle("is-off", page >= pages.length - 1);
      $("catPageInfo").textContent = fa(page + 1) + " / " + fa(pages.length);
    }

    function render() {
      var focused = document.activeElement;
      var focusKey = focused && nav.contains(focused) ? focused.getAttribute("data-cat") : "";
      if (!entries.length) buildEntries();
      if (!heights || !stacked()) paginate();
      else if (pageOfEntry(entryOfCat(focusKey || state.cat.key)) === page) {
        var items = box.querySelectorAll("[data-cat]");
        for (var i = 0; i < items.length; i += 1) {
          items[i].classList.toggle("is-active", items[i].getAttribute("data-cat") === state.cat.key);
        }
        return;
      }
      var at = entryOfCat(focusKey || (state.cat ? state.cat.key : ""));
      page = at >= 0 ? pageOfEntry(at) : Math.min(page, pages.length - 1);
      draw();
      if (focusKey) focusCat(focusKey);
      // Phones: the sideways strip shows the open category.
      var active = !stacked() && box.querySelector(".cat-item.is-active");
      if (active) box.scrollLeft += active.getBoundingClientRect().left - box.getBoundingClientRect().left -
        (box.clientWidth - active.offsetWidth) / 2;
    }

    function focusEntry(index) {
      var p = pageOfEntry(index);
      if (p !== page) {
        page = p;
        draw();
      }
      var el = box.querySelector('[data-e="' + index + '"]');
      if (el) el.focus();
      return Boolean(el);
    }

    function focusCat(key) {
      var at = entryOfCat(key);
      return at >= 0 && focusEntry(at);
    }

    // Up/Down inside the sidebar, across pages; false at either end.
    function step(from, delta) {
      var index = Number(from.getAttribute("data-e"));
      for (var i = index + delta; i >= 0 && i < entries.length; i += delta) {
        if (entries[i].cat) return focusEntry(i);
      }
      return false;
    }

    function turn(delta) {
      var target = page + delta;
      if (target < 0 || target >= pages.length) return;
      var inBar = nav.contains(document.activeElement) && document.activeElement.getAttribute("data-e");
      page = target;
      draw();
      if (inBar) {
        var first = box.querySelector(".cat-item");
        if (first) first.focus();
      }
    }

    $("catPrev").addEventListener("click", function () {
      turn(-1);
    });
    $("catNext").addEventListener("click", function () {
      turn(1);
    });
    var wheelAt = 0;
    box.addEventListener("wheel", function (event) {
      if (!stacked()) return;
      event.preventDefault();
      if (now() - wheelAt < 280 || !event.deltaY) return;
      wheelAt = now();
      turn(event.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    var resizeTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        heights = null;
        render();
      }, 150);
    });

    return {
      el: nav,
      render: render,
      step: step,
      focusActive: function () {
        return focusCat(state.cat ? state.cat.key : "fas") || Boolean(box.querySelector(".cat-item") && box.querySelector(".cat-item").focus());
      },
    };
  })();

  function renderCategories() {
    catbar.render();
  }

  function showListMessage(title, text, withRetry) {
    var box = $("listMsg");
    box.textContent = "";
    var strong = document.createElement("strong");
    strong.textContent = title;
    box.appendChild(strong);
    if (text) {
      var span = document.createElement("span");
      span.textContent = text;
      box.appendChild(span);
    }
    if (withRetry) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "btn primary";
      button.setAttribute("data-nav", "");
      button.textContent = "دوباره تلاش کن";
      button.addEventListener("click", function () {
        loadCategory(state.cat.key, true);
      });
      box.appendChild(button);
    }
    setHidden(box, false);
    setHidden(list.el, true);
    list.updatePager();
  }

  function updateFoot(savedAt) {
    var foot = $("listFootText");
    if (savedAt !== null) state.savedAt = savedAt;
    foot.textContent = state.source
      ? (state.source === "remote" ? "فهرست آنلاین" : "فهرست همراه برنامه") + "\nدر این دسته " + fa(state.channels.length) + " شبکه نمایش داده می شود." +
        (hiddenCount ? "\n" + fa(hiddenCount) + " شبکه دیگر آدرس سازگار با این پخش کننده نداشتند." : "")
      : "این فهرست روی همین دستگاه ذخیره می شود.";
  }

  function applyView(keepFocus) {
    var query = normalize(state.query).replace(/\s/g,"");
    state.view = query
      ? state.channels.filter(function (channel) {
          if (!channel.searchKey) {
            channel.searchKey = normalize(displayName(channel) + channel.name + channel.group + channel.id + (gem ? gem.alias(channel.base) : "")).replace(/\s/g,"");
          }
          return channel.searchKey.indexOf(query) !== -1 || String(channel.num) === query;
        })
      : state.channels;
    $("count").textContent = fa(state.view.length);
    setHidden($("scanBtn"), !state.channels.length);
    if (!state.view.length) {
      preview(null);
      if (query) showListMessage("شبکه ای پیدا نشد", "عبارت دیگری را امتحان کن", false);
      else if (state.cat.favorites) showListMessage("هنوز شبکه ای اضافه نکردی", "روی ستاره کنار دکمه پخش بزن تا شبکه را اینجا ببینی.", false);
      else if (state.cat.recent) showListMessage("هنوز شبکه ای ندیدی", "بعد از شروع پخش، شبکه اینجا ذخیره می شود.", false);
      else if (hiddenCount) {
        showListMessage(
          "شبکه های این دسته در مرورگر پخش نمی شوند",
          fa(hiddenCount) + " شبکه فقط از سایت خود پخش کننده (مثلا تلوبیون) یا با لینک ناامن پخش می شوند و منبع، پخش در سایت های دیگر را مسدود کرده است.",
          false,
        );
      } else showListMessage("این فهرست خالی است", "", false);
      return;
    }
    setHidden($("listMsg"), true);
    setHidden(list.el, false);
    var index = 0;
    var target = state.current ? state.current.id : prefs.lastId;
    if (!query && target) index = Math.max(0, list.indexOfId(target));
    list.reset(index);
    if (keepFocus) list.focus(index);
    else preview(state.view[index]);
  }

  function adoptPendingFavorites(channels) {
    if (!prefs.pendingFavoriteIds.length) return;
    var changed = false;
    channels.forEach(function (channel) {
      var at = prefs.pendingFavoriteIds.indexOf(channel.id);
      if (at !== -1 && !isFavorite(channel.id)) {
        prefs.favorites.push(favoriteRecord(channel));
        prefs.pendingFavoriteIds.splice(at, 1);
        changed = true;
      }
    });
    if (changed) {
      savePrefs();
      renderCategories();
    }
  }

  function setChannels(channels, keepFocus, savedAt) {
    scan.stop();
    state.channels = orderChannels(channels);
    if (!state.cat.favorites && !state.cat.recent && prefs.favorites.length) {
      var latest = Object.create(null);
      channels.forEach(function (item) { latest[item.id] = item; });
      prefs.favorites = prefs.favorites.map(function (fav) {
        return latest[fav.id] ? favoriteRecord(latest[fav.id]) : fav;
      });
      savePrefs();
    }
    adoptPendingFavorites(channels);
    applyView(keepFocus);
    updateFoot(savedAt);
  }

  var countryRows;
  function loadCategory(key, forceRefresh) {
    scan.stop();
    probe.cancelDwell();
    probe.abortAll();
    var cat = categoryByKey(key) || categoryByKey("fas");
    $("listTitle").textContent = cat.title;
    $("listTitle").title = cat.title;
    setHidden($("countryChange"), !cat.country);
    var selected = cat.country ? "countriesTab" : cat.favorites ? "favTab" : cat.recent ? "recentTab" : "channelsTab";
    ["channelsTab","countriesTab","favTab","recentTab"].forEach(function (id) {
      $(id).classList.toggle("selected", id === selected);
      $(id).setAttribute("aria-pressed", String(id === selected));
    });
    if (selected === "channelsTab") prefs.lastCategory = cat.key;
    var focusInList = list.hasFocus() || !document.activeElement || document.activeElement === document.body;
    state.cat = cat;
    state.view = [];
    state.channels = [];
    setHidden($("scanBtn"), true);
    preview(null);
    state.query = "";
    $("search").value = "";
    prefs.cat = cat.key;
    savePrefs();
    renderCategories();
    state.loadToken += 1;
    var token = state.loadToken;

    if (cat.favorites || cat.recent) {
      state.source = "";
      hiddenCount = 0;
      setChannels((cat.recent ? recent : prefs.favorites).slice(), focusInList, 0);
      return Promise.resolve();
    }

    showListMessage("در حال باز کردن فهرست «" + cat.title + "»…", "", false);
    $("count").textContent = "";

    var source = cat.country ? categoryByKey("all") : cat;
    function show(text, savedAt, refocus) {
      setChannels(parseList(JSON.parse(text)), refocus, savedAt);
    }

    if (!forceRefresh && cat.country && countryRows) {
      state.source = "local";
      setChannels(parseList({c:countryRows[cat.country] || []}), focusInList, now());
      return Promise.resolve();
    }
    countryRows = null;
    return cacheGet(CACHE_PREFIX + source.key).then(function (stored) {
      if (token !== state.loadToken) return null;
      var cached = stored && stored.text ? stored : null;
      // Read online less than 12 hours ago: no network at all.
      if (!cat.country && cached && cached.v === "remote" && now() - cached.t < REMOTE_FRESH_MS && !forceRefresh) {
        try {
          state.source = "remote";
          show(cached.text, cached.t, focusInList);
          return null;
        } catch (e) {
          cached = null;
        }
      }
      if (forceRefresh) remoteDown(false); // "Retry" gives the online source another chance
      var request = { cancel: function () {} };
      // Fetch the compact same-origin list once, also used on remote timeout.
      var bundled;
      function local() {
        if (!bundled) bundled = loadLocal(source, cached, forceRefresh);
        return bundled;
      }
      var lists = window.MowjLists;
      var job = {
        remote: !cat.country && lists && REMOTE_SOURCES[cat.key] ? function () {
          return loadRemote(cat, request, local().catch(function () { return null; }));
        } : null,
        local: local,
        onFresh: function (value) {
          if (state.loadToken === token) cachePut(CACHE_PREFIX + source.key, value.text, "remote");
        },
        isUnreachable: function () {
          return remoteDown();
        },
        markUnreachable: function () {
          remoteDown(true);
        },
        cancelRemote: function () {
          request.cancel();
        },
        timeoutMs: REMOTE_TIMEOUT_MS,
      };
      var load = lists ? lists.loadWithFallback(job) : job.local().then(function (value) {
        return { source: "local", value: value };
      });
      return load.then(function (result) {
        if (token !== state.loadToken) return;
        state.source = result.source;
        var value = result.value;
        if (result.source === "remote") cachePut(CACHE_PREFIX + source.key, value.text, "remote");
        else if (!value.fromCache) cachePut(CACHE_PREFIX + source.key, value.text, value.version);
        if (value.fromCache && value.stale) toast("فهرست تازه باز نشد. نسخه ذخیره شده نمایش داده می شود.");
        var data = value.data;
        if (cat.country) {
          countryRows = window.MowjLists.byCountry(data.c);
          data = {c:countryRows[cat.country] || []};
        }
        setChannels(parseList(data), list.hasFocus() || (focusInList && document.activeElement === document.body), value.savedAt || now());
      }).catch(function (error) {
        if (token !== state.loadToken) return;
        var url = error.url || listUrl(source, null);
        var reason = error instanceof SyntaxError || error.message === "bad list" ? "فایل خراب است"
          : error.message === "timeout" ? "پاسخ نیامد"
          : error.message === "network" ? "اتصال برقرار نشد" : error.message;
        if (window.console) console.warn("[mowj] could not load " + url + ": " + error.message);
        showListMessage(
          "فهرست شبکه ها باز نشد",
          "فایل " + url.split("?")[0] + " خوانده نشد (" + reason + "). اگر سایت روی هاست خودت است، مطمئن شو پوشه tv/data کامل آپلود شده است.",
          true,
        );
      });
    });
  }

  // Remember unreachable sources for a day.
  function remoteDown(value) {
    if (value === true) {
      writeJson(REMOTE_DOWN_KEY, now());
      return true;
    }
    if (value === false) {
      removeKey(REMOTE_DOWN_KEY);
      return false;
    }
    var since = Number(readJson(REMOTE_DOWN_KEY, 0)) || 0;
    return now() - since < REMOTE_DOWN_MS;
  }

  // One try at the online playlists of a category, cut off after REMOTE_TIMEOUT_MS.
  function loadRemote(cat, request, bundled) {
    var lists = window.MowjLists;
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var xhrs = [];
    request.cancel = function () {
      if (controller) controller.abort();
      xhrs.forEach(function (xhr) {
        xhr.abort();
      });
    };
    var texts = REMOTE_SOURCES[cat.key].map(function (path) {
      var url = REMOTE_BASE + path + ".m3u";
      if (controller && typeof fetch === "function") {
        return fetch(url, { credentials: "omit", signal: controller.signal }).then(function (response) {
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.text();
        });
      }
      return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        xhrs.push(xhr);
        xhr.open("GET", url, true);
        xhr.timeout = REMOTE_TIMEOUT_MS; // TV browsers without AbortController
        xhr.onload = function () {
          if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.responseText);
          else reject(new Error("HTTP " + xhr.status));
        };
        xhr.onerror = xhr.ontimeout = xhr.onabort = function () {
          reject(new Error("network"));
        };
        xhr.send();
      });
    });
    return Promise.all([Promise.all(texts), bundled]).then(function (results) {
      var bodies = results[0];
      var entries = [];
      bodies.forEach(function (text) {
        entries = entries.concat(lists.parseM3u(text));
      });
      if (!entries.length) throw new Error("bad list");
      if (results[1]) entries = lists.mergeBundled(entries, results[1].data.c);
      var built = lists.buildRows(entries, {
        corsLockedHosts: CORS_LOCKED_HOSTS,
        logoFor: function (base, logoUrl) {
          return logoUrl ? lists.logoName(base) : "";
        },
      });
      if (!built.c.length) throw new Error("bad list"); // empty or not a playlist: use the bundled copy
      var data = { format: 2, v: "remote", hidden: built.hidden, playable: built.playable, c: built.c };
      return { data: data, text: JSON.stringify(data) };
    });
  }

  // The copy bundled with the site, checked against data/index.json.
  function loadLocal(cat, cached, forceRefresh) {
    return loadDataIndex().then(function (index) {
      if (cached && cached.v !== "remote" && !forceRefresh && (!index || cached.v === index.v)) {
        try {
          return { data: JSON.parse(cached.text), text: cached.text, fromCache: true, savedAt: cached.t };
        } catch (e) {
          cached = null;
        }
      }
      var url = listUrl(cat, index);
      return fetchText(url, cat.timeout || 25000, forceRefresh).then(function (text) {
        var data = JSON.parse(text);
        if (!data || !Array.isArray(data.c)) throw new Error("bad list");
        return { data: data, text: text, version: data.v || (index && index.v) };
      }).catch(function (error) {
        if (cached) {
          try {
            return { data: JSON.parse(cached.text), text: cached.text, fromCache: true, stale: true, savedAt: cached.t };
          } catch (e) {
            /* report the original error */
          }
        }
        error.url = url;
        throw error;
      });
    });
  }

  function toggleFavorite(chosen) {
    var channel = chosen && chosen.id ? chosen : state.current;
    if (!channel) {
      toast("ابتدا یک شبکه پخش کن");
      return;
    }
    if (isFavorite(channel.id)) {
      prefs.favorites = prefs.favorites.filter(function (fav) {
        return fav.id !== channel.id;
      });
      toast("از محبوب ها حذف شد");
    } else {
      prefs.favorites.push(favoriteRecord(channel));
      toast("به محبوب ها اضافه شد ★");
    }
    savePrefs();
    ui.updateFavorite();
    preview(previewChannel);
    renderCategories();
    if (state.cat && state.cat.favorites) {
      loadCategory("fav", false);
    } else {
      list.reset(list.getFocusIndex());
    }
  }

  // Channel switching and number entry

  function switchChannel(delta) {
    if (!state.view.length) return;
    var index = state.current ? list.indexOfId(state.current.id) : -1;
    if (index < 0) index = list.getFocusIndex() - (delta > 0 ? 1 : -1);
    var next = (index + delta + state.view.length) % state.view.length;
    // CH+/CH- step over channels that usually fail here (unless every channel does).
    for (var tries = 0; tries < state.view.length && rankOf(state.view[next].id) === 2; tries += 1) {
      next = (next + delta + state.view.length) % state.view.length;
    }
    var channel = state.view[next];
    player.play(channel);
    if (!fullscreen.active && list.hasFocus()) list.focus(next);
    else list.select(next);
  }

  var numpad = (function () {
    var buffer = "";
    var timer = null;

    function commit() {
      var number = Number(buffer);
      buffer = "";
      setHidden($("numpad"), true);
      if (!number) return;
      var channel = null;
      for (var i = 0; i < state.channels.length; i += 1) {
        if (state.channels[i].num === number) channel = state.channels[i];
      }
      if (!channel) {
        toast("شبکه شماره " + fa(number) + " وجود ندارد");
        return;
      }
      if (state.query) {
        state.query = "";
        $("search").value = "";
        applyView(false);
      }
      var index = list.indexOfId(channel.id);
      player.play(channel);
      if (list.hasFocus()) list.focus(index);
      else list.reset(index);
    }

    return {
      push: function (digit) {
        if (buffer.length >= Math.max(4, String(state.channels.length).length)) buffer = "";
        buffer += String(digit);
        $("numpad").textContent = fa(buffer) + "‒";
        setHidden($("numpad"), false);
        clearTimeout(timer);
        timer = setTimeout(commit, buffer.length >= 3 ? 700 : 1500);
      },
      active: function () {
        return buffer.length > 0;
      },
      commitNow: function () {
        clearTimeout(timer);
        commit();
      },
    };
  })();

  // Spatial navigation for the D-pad

  function navScope() {
    var top = layers.top();
    if (top === "menu") return qualityMenu.el;
    if (top === "countries") return $("countriesModal");
    if (top === "quick") return $("quickModal");
    if (top === "help") return $("helpModal");
    if (top === "full") return $("player");
    return document.body;
  }

  function navCandidates(scope) {
    var nodes = scope.querySelectorAll("[data-nav]");
    var out = [];
    for (var i = 0; i < nodes.length; i += 1) {
      if (isVisible(nodes[i])) out.push(nodes[i]);
    }
    return out;
  }

  function moveFocus(direction) {
    var scope = navScope();
    var from = document.activeElement;
    if (!from || from === document.body || !scope.contains(from)) {
      var first = navCandidates(scope)[0];
      if (scope === document.body && state.view.length) list.focusCurrent();
      else if (first) first.focus();
      return true;
    }
    var source = from.getBoundingClientRect();
    var sx = source.left + source.width / 2;
    var sy = source.top + source.height / 2;
    var best = null;
    var bestScore = Infinity;
    navCandidates(scope).forEach(function (el) {
      if (el === from || el.contains(from)) return;
      if (el === list.el && list.el.contains(from)) return;
      var r = el.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var main;
      var cross;
      if (direction === "left" || direction === "right") {
        if (direction === "left" ? cx >= sx - 1 : cx <= sx + 1) return;
        main = direction === "left" ? Math.max(0, source.left - r.right) : Math.max(0, r.left - source.right);
        cross = Math.max(0, Math.max(r.top, source.top) - Math.min(r.bottom, source.bottom));
        if (r.bottom >= source.top && r.top <= source.bottom) cross = 0;
        else cross = Math.min(Math.abs(r.top - source.bottom), Math.abs(source.top - r.bottom));
      } else {
        if (direction === "up" ? cy >= sy - 1 : cy <= sy + 1) return;
        main = direction === "up" ? Math.max(0, source.top - r.bottom) : Math.max(0, r.top - source.bottom);
        if (r.right >= source.left && r.left <= source.right) cross = 0;
        else cross = Math.min(Math.abs(r.left - source.right), Math.abs(source.left - r.right));
      }
      var score = main + cross * 3 + Math.abs(direction === "left" || direction === "right" ? cy - sy : cx - sx) * 0.05;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    });
    if (!best) return false;
    // Entering the sidebar from the list or the player lands on the open category.
    if (catbar.el.contains(best) && !catbar.el.contains(from) && best.classList.contains("cat-item")) {
      catbar.focusActive();
      return true;
    }
    if (best === list.el) list.focusCurrent();
    else best.focus();
    return true;
  }

  // Keyboard / remote

  var KEY = {
    back: [8, 27, 461, 10009],
    chUp: [33, 427],
    chDown: [34, 428],
    playPause: [179, 10252],
    play: [415, 250],
    pause: [19],
    stop: [178, 413],
  };

  function keyIs(event, codes, names) {
    var code = event.keyCode || event.which;
    if (codes.indexOf(code) !== -1) return true;
    return names ? names.indexOf(event.key) !== -1 : false;
  }

  function digitOf(event) {
    var code = event.keyCode || event.which;
    if (code >= 48 && code <= 57) return code - 48;
    if (code >= 96 && code <= 105) return code - 96;
    return -1;
  }

  function directionOf(event) {
    var key = event.key;
    var code = event.keyCode || event.which;
    if (key === "ArrowUp" || key === "Up" || code === 38) return "up";
    if (key === "ArrowDown" || key === "Down" || code === 40) return "down";
    if (key === "ArrowLeft" || key === "Left" || code === 37) return "left";
    if (key === "ArrowRight" || key === "Right" || code === 39) return "right";
    return "";
  }

  function isEnter(event) {
    var code = event.keyCode || event.which;
    return event.key === "Enter" || code === 13;
  }

  function registerTvKeys() {
    // Samsung Tizen web apps only deliver media/colour/number keys after registering them.
    try {
      var input = window.tizen && window.tizen.tvinputdevice;
      if (!input) return;
      ["ChannelUp", "ChannelDown", "MediaPlayPause", "MediaPlay", "MediaPause", "MediaStop",
        "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].forEach(function (name) {
        try {
          input.registerKey(name);
        } catch (e) {
          /* not available on this model */
        }
      });
    } catch (e) {
      /* not a Tizen app */
    }
  }

  function onKeyDown(event) {
    var target = event.target;
    var inInput = target && target.tagName === "INPUT";
    var direction = directionOf(event);
    var top = layers.top();

    // Back
    if (keyIs(event, KEY.back, ["Escape", "GoBack", "BrowserBack", "Back"])) {
      var code = event.keyCode || event.which;
      if (inInput && code === 8) return; // Backspace edits text
      if (top) {
        event.preventDefault();
        layers.closeTop(false);
        return;
      }
      if (inInput) {
        event.preventDefault();
        if (target.value) {
          target.value = "";
          state.query = "";
          applyView(false);
        }
        list.focusCurrent();
        return;
      }
      if (state.query) {
        event.preventDefault();
        state.query = "";
        $("search").value = "";
        applyView(true);
        return;
      }
      if (!catbar.el.contains(target) && !fullscreen.active) {
        // Back from the list or the player goes to the category sidebar first.
        event.preventDefault();
        catbar.focusActive();
        return;
      }
      if (code === 8) event.preventDefault(); // never navigate away on Backspace
      return; // let the TV close the browser / go back
    }

    if (top === "countries" || top === "quick") return;
    if (top === "help" || top === "menu") {
      if (direction) {
        event.preventDefault();
        moveFocus(direction);
      }
      return;
    }

    if (inInput) {
      if (direction === "down" || isEnter(event)) {
        event.preventDefault();
        if (isEnter(event)) target.blur();
        list.focusCurrent();
      } else if (direction === "up") {
        event.preventDefault();
        moveFocus("up");
      }
      return;
    }

    // Media keys
    if (keyIs(event, KEY.playPause, ["MediaPlayPause"]) || keyIs(event, KEY.play, ["MediaPlay"]) ||
      keyIs(event, KEY.pause, ["MediaPause"])) {
      event.preventDefault();
      player.togglePause();
      return;
    }
    if (keyIs(event, KEY.stop, ["MediaStop"])) {
      event.preventDefault();
      if (!player.isPaused()) player.togglePause();
      return;
    }
    if (keyIs(event, KEY.chUp, ["ChannelUp", "PageUp"])) {
      event.preventDefault();
      switchChannel(1);
      return;
    }
    if (keyIs(event, KEY.chDown, ["ChannelDown", "PageDown"])) {
      event.preventDefault();
      switchChannel(-1);
      return;
    }

    var digit = digitOf(event);
    if (digit >= 0 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      numpad.push(digit);
      return;
    }
    if (isEnter(event) && numpad.active()) {
      event.preventDefault();
      numpad.commitNow();
      return;
    }

    // Fullscreen: up/down zap, left/right/OK reveal the controls.
    if (top === "full") {
      fullscreen.showUi();
      var inBar = $("bar").contains(target);
      if (direction === "up" || direction === "down") {
        event.preventDefault();
        if (inBar && direction === "up") {
          $("player").focus();
          return;
        }
        if (!inBar) switchChannel(direction === "up" ? -1 : 1);
        return;
      }
      if (!inBar && (direction === "left" || direction === "right" || isEnter(event))) {
        event.preventDefault();
        $("playBtn").focus();
        return;
      }
      if (inBar && direction) {
        event.preventDefault();
        // The portrait fallback rotates the toolbar clockwise with the video.
        if (document.body.classList.contains("phone-full") && window.innerHeight >= window.innerWidth) {
          direction = direction === "left" ? "up" : "down";
        }
        moveFocus(direction);
      }
      return;
    }

    // Category sidebar: up/down walk the categories (turning its pages), OK opens one.
    if (target && target.classList && target.classList.contains("cat-item") &&
      (direction === "up" || direction === "down")) {
      event.preventDefault();
      if (!catbar.step(target, direction === "down" ? 1 : -1) && direction === "down" &&
        isVisible($("catPager"))) {
        $("catNext").focus(); // past the last category: the sidebar's page buttons
      }
      return;
    }

    if (target && target.classList && target.classList.contains("row") && direction === "left" && !state.current) {
      event.preventDefault(); $("tune").focus(); return;
    }
    if (target === $("tune") && direction === "right") {
      event.preventDefault(); list.focusCurrent(); return;
    }
    // Channel list: up/down walk the list, OK plays.
    if (target && target.classList && target.classList.contains("row")) {
      var index = Number(target.getAttribute("data-i"));
      if (direction === "down") {
        event.preventDefault();
        if (index < state.view.length - 1) list.focus(index + 1);
        else if (isVisible($("pager"))) $("pageNext").focus(); // the buttons right below the list

        return;
      }
      if (direction === "up") {
        event.preventDefault();
        if (index > 0) list.focus(index - 1);
        else $("search").focus();
        return;
      }
      if (isEnter(event)) {
        event.preventDefault();
        list.activate(index);
        return;
      }
    }

    if (target === $("player")) {
      if (isEnter(event)) {
        event.preventDefault();
        if (state.current) fullscreen.enter();
        else list.activate(list.getFocusIndex());
        return;
      }
    }

    if (direction === "up" && $("bar").contains(target)) {
      event.preventDefault();
      $("player").focus();
      return;
    }

    if (direction) {
      event.preventDefault();
      moveFocus(direction);
    }
  }

  // Wiring

  var previewChannel = null;
  var recent = readJson("mowj-tv-recent", []);
  if (!Array.isArray(recent)) recent = [];
  var names = window.MowjNames || {};
  var priority = Object.create(null);
  Object.keys(names).forEach(function (id,i) { priority[id] = i+1; });
  function displayName(c) {return names[c.base] || c.name;}
  function preview(c) {
    if (state.current) return;
    if (previewChannel !== c) list.markPreview(c);
    previewChannel = c;
    window.MowjNavigation.showPreview(c);
  }
  function bind() {
    function showTab(key) {
      loadCategory(key, false).then(function () {
        if (state.cat.key !== key) return;
        if (state.cat.country && state.view.length && !layers.top()) list.focusCurrent();
        if ($("listTitle").getBoundingClientRect().top > window.innerHeight * 0.55) $("listTitle").scrollIntoView();
      });
    }
    window.MowjNavigation({
      $: $,
      state: state,
      prefs: prefs,
      layers: layers,
      list: list,
      player: player,
      fullscreen: fullscreen,
      parseList: parseList,
      categoryByKey: categoryByKey,
      loadLocal: loadLocal,
      favoriteRecord: favoriteRecord,
      setIcon: setIcon,
      isFavorite: isFavorite,
      paintLogo: paintLogo,
      displayName: displayName,
      readJson: readJson,
      writeJson: writeJson,
      setHidden: setHidden,
      isVisible: isVisible,
      normalize: normalize,
      fa: fa,
      toast: toast,
      navCandidates: navCandidates,
      directionOf: directionOf,
      isEnter: isEnter,
      moveFocus: moveFocus,
      preview: function () {return previewChannel;},
      history: function () {return recent;},
    }, showTab);
    $("channelsTab").onclick = function () {showTab(prefs.lastCategory || "fas");};
    $("favTab").onclick = function () {showTab("fav");};
    $("recentTab").onclick = function () {showTab("recent");};
    $("infoBtn").onclick = function () {openHelp(true);};
    $("tune").onclick = function () {if (previewChannel) {player.play(previewChannel); $("playBtn").focus();}};
    $("pin").onclick = function () {if (previewChannel) toggleFavorite(previewChannel);};
    document.addEventListener("keydown", onKeyDown);

    var search = $("search");
    var searchTimer = null;
    search.setAttribute("data-nav", "");
    search.addEventListener("input", function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.query = search.value;
        applyView(false);
      }, 130);
    });
    search.addEventListener("focus", function () {
      search.parentNode.classList.add("is-focus");
    });
    search.addEventListener("blur", function () {
      search.parentNode.classList.remove("is-focus");
    });

    list.el.setAttribute("data-nav", "");
    $("player").setAttribute("data-nav", "");
    ["sleepBtn", "helpBtn", "playBtn", "prevBtn", "nextBtn", "volDownBtn", "muteBtn", "volUpBtn",
      "qualityBtn", "favBtn", "fullBtn", "retryBtn", "skipBtn", "helpClose"].forEach(function (id) {
      $(id).setAttribute("data-nav", "");
    });

    $("playBtn").addEventListener("click", function () {
      player.togglePause();
    });
    $("prevBtn").addEventListener("click", function () {
      switchChannel(-1);
    });
    $("nextBtn").addEventListener("click", function () {
      switchChannel(1);
    });
    $("volDownBtn").addEventListener("click", function () {
      setVolume((video.muted ? 0 : video.volume) - 0.1);
    });
    $("volUpBtn").addEventListener("click", function () {
      setVolume((video.muted ? 0 : video.volume) + 0.1);
    });
    $("muteBtn").addEventListener("click", toggleMute);
    $("qualityBtn").addEventListener("click", function () {
      qualityMenu.open($("qualityBtn"));
    });
    $("favBtn").addEventListener("click", toggleFavorite);
    $("fullBtn").addEventListener("click", fullscreen.toggle);
    $("scanBtn").addEventListener("click", scan.start);
    $("helpBtn").addEventListener("click", openHelp);
    $("helpClose").addEventListener("click", function () {
      layers.close("help");
    });
    $("helpModal").addEventListener("click", function (event) {
      if (event.target === $("helpModal")) layers.close("help");
    });
    $("sleepBtn").addEventListener("click", cycleSleep);
    $("player").addEventListener("click", function (event) {
      if (event.target === video || event.target === $("player")) {
        if (fullscreen.active) fullscreen.showUi();
        else if (!state.current) list.activate(list.getFocusIndex());
      }
    });
    document.addEventListener("click", function (event) {
      if (layers.top() === "menu" && !qualityMenu.el.contains(event.target) && event.target !== $("qualityBtn") &&
        !$("qualityBtn").contains(event.target)) {
        layers.close("menu");
      }
    });
    $("bar").addEventListener("focusin", fullscreen.showUi);
  }

  function init() {
    if (!Element.prototype.closest) {
      Element.prototype.closest = function (selector) {
        var matches = this.matches || this.webkitMatchesSelector || this.msMatchesSelector;
        if (matches.call(this, selector)) return this;
        var el = this.parentElement;
        while (el && el.nodeType === 1) {
          if (matches.call(el, selector)) return el;
          el = el.parentElement;
        }
        return null;
      };
    }
    cleanupOldStorage();
    registerTvKeys();
    video.volume = prefs.volume;
    video.muted = prefs.muted;
    syncVolume();
    ui.qualityState(null);
    bind();
    updateClock();
    setInterval(updateClock, 20000);
    scheduleSleep();
    loadCategory(prefs.cat, false).then(function () {
      if (!fullscreen.phone && (!document.activeElement || document.activeElement === document.body)) list.focusCurrent();
    });
  }

  init();
})();
