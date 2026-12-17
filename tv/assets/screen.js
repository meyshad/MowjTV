// A phone turns fullscreen with the picture. Manual exit lasts until the
// next rotation. The existing fullscreen controller handles native denial.
window.MowjPhone = function (ctx) {
  "use strict";
  var full = ctx.fullscreen;
  var video = ctx.$("video");
  var portraitSeen = false, auto = false, attempted = false, timer;
  full.manualPhone = function () { auto = false; attempted = true; };
  function update() {
    var w = window.innerWidth, h = window.innerHeight;
    if (w <= 600 && w < h) portraitSeen = true;
    var touch = navigator.maxTouchPoints > 0 || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    full.phone = Math.min(w,h) <= 540 && Math.max(w,h) <= 980 && (touch || portraitSeen);
    var wide = full.phone && w > h && w >= 520;
    if (!wide) {
      attempted = false;
      if (auto && full.active && ctx.layers.top() === "full") full.exit();
      if (!full.active) auto = false;
      return;
    }
    if (!full.active) auto = false;
    if (attempted || full.active || ctx.layers.top() || document.visibilityState === "hidden" ||
        /^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName) || !ctx.player.isPlayingNow()) return;
    attempted = auto = true;
    full.enter(true);
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(update,140);
  }
  window.addEventListener("resize",schedule);
  window.addEventListener("orientationchange",schedule);
  document.addEventListener("visibilitychange",schedule);
  document.addEventListener("focusin",schedule);
  video.addEventListener("playing",schedule);
  update();
};

// The browser owns fullscreen and orientation. Keep the same video attached
// during rotation and use the native video player on WebKit-only devices.
window.MowjScreen = function (full, video, $) {
  "use strict";
  var root = document.documentElement, classes = document.body.classList;
  var orientation = window.screen && window.screen.orientation;
  var request = root.requestFullscreen || root.webkitRequestFullscreen;
  var enterVideo = video.webkitEnterFullscreen || video.webkitEnterFullScreen;
  var locked = false, native = false, inVideo = false, manual = false, generation = 0;

  function element() {
    return document.fullscreenElement || document.webkitFullscreenElement;
  }
  function ignore() {}
  function unlock() {
    if (!locked) return;
    locked = false;
    try { orientation.unlock(); } catch (e) { /* Already released by the OS. */ }
  }
  function landscape() {
    if (!manual || !full.phone || locked || !orientation || !orientation.lock) return;
    try {
      locked = true;
      var id = generation;
      var result = orientation.lock("landscape");
      if (result && result.catch) result.catch(function () {
        if (id === generation) locked = false;
      });
    } catch (e) { locked = false; }
  }
  function changed() {
    if (!full.active) return;
    if (element() === root) {
      native = true;
      classes.remove("offer-native");
      landscape();
    } else if (native) {
      native = false;
      full.exit();
    }
  }
  function enter(automatic) {
    var id = ++generation;
    manual = !automatic;
    if (full.phone) {
      classes.add("phone-full");
      if (manual) {
        full.manualPhone();
        classes.remove("offer-native");
      }
    }
    $("fullBtn").setAttribute("aria-label","خروج از تمام صفحه");
    function fallback() {
      if (id !== generation || !full.active || native || !full.phone) return;
      if (automatic) {
        if (request || enterVideo) classes.add("offer-native");
      } else if (enterVideo && video.readyState && video.webkitSupportsFullscreen !== false) {
        try {
          enterVideo.call(video);
          inVideo = true;
        } catch (e) { /* The rotated in-page view is still usable. */ }
      }
    }
    if (!request || (full.phone && document.fullscreenEnabled === false && enterVideo)) {
      fallback();
      return;
    }
    try {
      var result = full.phone && root.requestFullscreen ?
        request.call(root, {navigationUI:"hide"}) : request.call(root);
      if (result && result.then) result.then(function () {
        if (id === generation) changed();
        else if (!full.active && element() === root) leaveRoot();
      }, fallback);
    } catch (e) { fallback(); }
  }
  function leaveRoot() {
    var exit = document.exitFullscreen || document.webkitExitFullscreen;
    try {
      var result = exit.call(document);
      if (result && result.catch) result.catch(ignore);
    } catch (e) { /* Already closed. */ }
  }
  function exit() {
    generation++;
    manual = native = false;
    unlock();
    if (element() === root) leaveRoot();
    if (inVideo) {
      inVideo = false;
      try { video.webkitExitFullscreen(); } catch (e) { /* Already closed. */ }
    }
    classes.remove("phone-full");
    classes.remove("offer-native");
    $("fullBtn").setAttribute("aria-label","تمام صفحه");
  }
  video.addEventListener("webkitendfullscreen",function () {
    if (!inVideo) return;
    inVideo = false;
    full.exit();
  });
  document.addEventListener("fullscreenchange",changed);
  document.addEventListener("webkitfullscreenchange",changed);
  $("nativeBtn").addEventListener("click",function () {
    enter(false);
    full.showUi();
  });
  $("fitBtn").addEventListener("click",function () {
    var fit = classes.toggle("fit-picture");
    $("fitBtn").setAttribute("aria-label",fit ? "پر کردن صفحه" : "نمایش کامل تصویر");
    full.showUi();
  });
  return {enter:enter, exit:exit};
};
