/* Only the PHP deployment has the extra HLS routes. */
(function () {
  "use strict";
  var channels = __CHANNELS__;
  var anchor = document.createElement("a");
  anchor.href = "gem.php";
  var endpoint = anchor.href;
  var names = {};
  Object.keys(channels).forEach(function (base) { names[base] = channels[base][2]; });
  Object.keys(window.MowjNames).forEach(function (key) { names[key] = window.MowjNames[key]; });
  window.MowjNames = names;

  function primary(c) {
    return c[4] || "https://ib.abntv.live/hls/" + c[0] + ".m3u8";
  }
  function extend(rows, category) {
    if (!category) return;
    var cooking = category.key === "cooking";
    if (!cooking && category.key !== "fas" && category.key !== "all" && category.country !== "TR") return;
    var missing = Object.create(null);
    Object.keys(channels).forEach(function (key) {
      if (!cooking || channels[key][3] === "cooking") missing[key] = true;
    });
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).indexOf("GEM") === 0) delete missing[rows[i][0].split("@")[0]];
    }
    Object.keys(missing).forEach(function (key) {
      var c = channels[key];
      rows.push([key + "@SD", c[2], "", c[3], 0, 0, [primary(c)]]);
    });
  }

  function supports(channel) {
    return !!(channels[channel.base] || /^[\w.+-]+@[\w.+-]+$/.test(channel.id));
  }
  // Resolve only the selected feed. The server validates exact IDs against the catalog.
  function plan(channel, limit) {
    var c = channels[channel.base];
    if (!supports(channel)) return channel.sources.slice(0,limit);
    var urls = [];
    if (c) urls.push(primary(c));
    channel.sources.forEach(function (s) {
      if (s.url.indexOf("/gem.php?") < 0 && urls.indexOf(s.url) < 0) urls.push(s.url);
    });
    var out = [], index = 0;
    function direct(url) {out.push({url:url, direct:true});}
    function relay(query) {out.push({url:endpoint + "?" + query + "&file=live.m3u8", proxy:true});}
    if (c) {
      direct(urls[index++]);
      relay("c=" + c[0]);
    } else {
      while (index < Math.min(urls.length, 2)) direct(urls[index++]);
      var key = encodeURIComponent(channel.id);
      relay("p=" + key);
      if (urls.length > 1) relay("p=" + key + "~1");
    }
    while (index < urls.length && index < limit) direct(urls[index++]);
    return out;
  }
  // Give slow, large first segments one extra window only while data is arriving.
  function wait(source, hls, ready) {
    if (source.direct && ready && !source.extended) {
      source.extended = true;
      return true;
    }
    if (!ready || !hls || source.grace) return false;
    var current = hls.inFlightFragments;
    var main = current && current.main;
    var stats = main && main.frag && main.frag.stats;
    if (!stats || stats.aborted || stats.loading.end || !(stats.loaded >= 65536)) return false;
    source.grace = true;
    return true;
  }
  // Count a stall once, until playback advances or a new connection starts.
  // Each plan owns its history. A new channel always starts directly.
  function interrupt(player, time, failedStart) {
    var sources = player.sources, i = player.si;
    var current = sources[i];
    if (!current || !current.direct || current.counted || player.userPaused || player.prompt ||
        document.visibilityState === "hidden" || navigator.onLine === false) return false;
    if (failedStart && !current.interruptedAt) return false;
    current.counted = true;
    var previous = current.interruptedAt;
    current.interruptedAt = time;
    if (!previous || time - previous > 60000) return false;

    // Prefer untried relay routes and keep remaining direct mirrors in reserve.
    var next = i + 1;
    for (var j = next; j < sources.length; j++) {
      if (!sources[j].proxy) continue;
      sources[j].unstable = true;
      if (j !== next) sources.splice(next, 0, sources.splice(j, 1)[0]);
      next++;
    }
    return next > i + 1;
  }
  window.MowjGem = {
    interrupt:interrupt,
    wait:wait,
    extend:extend, plan:plan,
    supports:supports,
    alias:function (base) {return channels[base] ? channels[base][1] : "";}
  };
})();
