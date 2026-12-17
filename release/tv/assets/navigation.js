window.MowjNames = {
    "MBCPersia.ae":"ام بی سی پرشیا", "IranInternational.uk":"ایران اینترنشنال", "PersianaCinema.fr":"پرشیانا سینما",
    "iFilm2.ir":"آی فیلم ۲", "PMC.ae":"پی ام سی", "VoATVPersian.us":"صدای آمریکا", "YourTimeTV.ir":"یور تایم",
    "NavahangTV.fi":"نواهنگ", "AVASeries.ir":"آوا سریال", "PersianaFamily.fr":"پرشیانا فمیلی", "TinTV.us":"تین تی وی",
    "IranPress.ir":"ایران پرس","4UTV.tr":"فور یو", "KalemehTV.uk":"کلمه", "Manoto.uk":"من و تو", "iFilmPersian.ir":"آی فیلم"
  };

/* Country selection and editable shortcuts share the player and focus manager. */
window.MowjNavigation = function (ctx, showTab) {
  "use strict";
  var $ = ctx.$;
  var state = ctx.state;
  var prefs = ctx.prefs;
  var layers = ctx.layers;
  var list = ctx.list;
  var player = ctx.player;
  var fullscreen = ctx.fullscreen;
  var parseList = ctx.parseList;
  var categoryByKey = ctx.categoryByKey;
  var loadLocal = ctx.loadLocal;
  var favoriteRecord = ctx.favoriteRecord;
  var paintLogo = ctx.paintLogo;
  var displayName = ctx.displayName;
  var readJson = ctx.readJson;
  var writeJson = ctx.writeJson;
  var setHidden = ctx.setHidden;
  var isVisible = ctx.isVisible;
  var normalize = ctx.normalize;
  var fa = ctx.fa;
  var toast = ctx.toast;
  var navCandidates = ctx.navCandidates;
  var directionOf = ctx.directionOf;
  var isEnter = ctx.isEnter;
  var moveFocus = ctx.moveFocus;

  function quickAccess() {
    var key = "mowj-tv-quick-v1";
    var seeds = parseList({c:window.MowjCatalog ? window.MowjCatalog.shortcuts : []}, true);
    var defaults = seeds.slice(0,6);
    while (defaults.length < 6) defaults.push(null);
    var saved = readJson(key, null);
    var items = Array.isArray(saved) && saved.length === 6 ? saved : defaults.slice();
    items = items.map(function (item) {
      if (!item) return null;
      var fresh = seeds.filter(function (c) {return c.id === item.id;})[0];
      return fresh || item;
    });
    // Migrate the original fourth slot once. Keep custom tiles and later edits.
    var migrated = "mowj-tv-quick-food-v1";
    if (!readJson(migrated,false)) {
      if (items[3] && items[3].base === "iFilm2.ir" && defaults[3] && defaults[3].base === "GEMFood.tr" &&
          !items.some(function (c) {return c && c.base === "GEMFood.tr";})) {
        items[3] = defaults[3];
        writeJson(key,items.map(function (c) {return c ? favoriteRecord(c) : null;}));
      }
      writeJson(migrated,true);
    }
    var dialog = $("quickModal"), input = $("quickSearch"), results = $("quickResults");
    var slots = $("slots"), all, draft, selected, loading = false, failed = false;

    function channelButton(channel, className) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = className;
      btn.setAttribute("data-nav","");
      var logo = document.createElement("span");
      logo.className = "logo";
      if (channel) paintLogo(logo, channel);
      else logo.textContent = "+";
      logo.setAttribute("aria-hidden","true");
      btn.appendChild(logo);
      var text = document.createElement("span");
      text.textContent = channel ? displayName(channel) : "افزودن";
      text.dir = "auto";
      btn.appendChild(text);
      btn.title = text.textContent;
      return btn;
    }

    function render() {
      $("tiles").textContent = "";
      items.forEach(function (channel, i) {
        var btn = channelButton(channel, "tile");
        btn.onclick = function () {
          if (!channel) {open(i); return;}
          var k = list.indexOfId(channel.id);
          if (k >= 0) {list.select(k); list.activate(k);}
          else if (state.current && state.current.id === channel.id && player.isActive()) fullscreen.enter();
          else player.play(channel);
        };
        $("tiles").appendChild(btn);
      });
    }

    function selectSlot(i) {
      selected = i;
      input.value = "";
      slots.textContent = "";
      draft.forEach(function (c, n) {
        var b = channelButton(c, "slot");
        b.setAttribute("aria-pressed", String(n === i));
        b.setAttribute("aria-label", "جایگاه " + fa(n+1) + "، " + b.title);
        b.onclick = function () { selectSlot(n); input.focus(); };
        slots.appendChild(b);
      });
      showResults();
    }

    function choose(c) {
      var other = c ? draft.findIndex(function (d) {return d && d.id === c.id;}) : -1;
      if (other !== -1) draft[other] = draft[selected];
      draft[selected] = c;
      selectSlot(selected);
      $("quickSave").focus();
    }

    var searchTimer;
    function showResults() {
      clearTimeout(searchTimer);
      var q = normalize(input.value).replace(/\s/g,"");
      var seen = Object.create(null);
      var options = [state.current, ctx.preview()].concat(prefs.favorites, ctx.history(), defaults, state.view.slice(0,12));
      if (q) loadSearch();
      results.textContent = "";
      results.scrollTop = 0;
      var matches = [], exact = [];
      function match(c) {
        if (!c || seen[c.id]) return;
        var alias = c.base === "GZT.tr" ? "جیزدتی" : window.MowjGem ? normalize(window.MowjGem.alias(c.base)).replace(/\s/g,"") : "";
        if (q) {
          if (!c.quickName) {
            c.quickName = normalize(c.name).replace(/\s/g,"");
            c.quickTitle = displayName(c) === c.name ? c.quickName : normalize(displayName(c)).replace(/\s/g,"");
          }
          if (c.quickTitle.indexOf(q)<0 && c.quickName.indexOf(q)<0 && alias.indexOf(q)<0) return;
        }
        seen[c.id] = true;
        if (q && (q === c.quickTitle || q === c.quickName || q === alias)) exact.push(c);
        else matches.push(c);
      }
      options.forEach(match);
      if (q) (all || seeds).forEach(match);
      var found = exact.concat(matches);
      function addPage(offset) {
        found.slice(offset,offset+24).forEach(function (c) {
          var b = channelButton(c,"pick");
          var n = draft.findIndex(function (d) {return d && d.id === c.id;});
          var hint = document.createElement("small");
          hint.textContent = n === selected ? "انتخاب شده" : n >= 0 ? "جابجایی با " + fa(n+1) : c.group || "";
          b.appendChild(hint);
          b.onclick = function () {choose(c);};
          results.appendChild(b);
        });
        if (found.length > offset+24) {
          var more = document.createElement("button");
          more.className = "pick";
          more.setAttribute("data-nav","");
          more.textContent = "نتایج بیشتر";
          more.onclick = function () {
            results.removeChild(more);
            var count = results.children.length;
            addPage(offset+24);
            results.children[count].focus();
          };
          results.appendChild(more);
        }
      }
      if (!q && draft[selected]) {
        var clear = document.createElement("button");
        clear.className = "pick clear-slot";
        clear.setAttribute("data-nav","");
        clear.textContent = "حذف «" + displayName(draft[selected]) + "» از این جایگاه";
        clear.onclick = function () {choose(null);};
        results.appendChild(clear);
      }
      addPage(0);
      if (!found.length || failed) {
        var note = document.createElement("p");
        note.textContent = failed ? "فهرست کامل باز نشد. دوباره ویرایش را باز کن." : loading ? "در حال جستجو…" : "شبکه ای پیدا نشد";
        results.appendChild(note);
      }
    }

    function open(i) {
      draft = items.slice();
      setHidden(dialog, false);
      layers.open("quick", function () {
        clearTimeout(searchTimer);
        all = null;
        results.textContent = "";
        setHidden(dialog,true);
        $("editQuick").focus();
      });
      failed = false;
      selectSlot(i);
      slots.children[i].focus();
    }

    function loadSearch() {
      if (all || loading || failed) return;
      if (state.cat.key === "all" && state.channels.length) {
        all = state.channels;
        return;
      }
      loading = true;
      loadLocal(categoryByKey("all"), null, false).then(function (value) {
        if (layers.top() === "quick") all = parseList(value.data, true);
      }).catch(function () {failed = true;}).then(function () {
        loading = false;
        if (layers.top() === "quick" && !results.contains(document.activeElement)) showResults();
      });
    }

    $("editQuick").onclick = function () {open(0);};
    $("quickSave").onclick = function () {
      items = draft.map(function (c) {return c ? favoriteRecord(c) : null;});
      var ok = writeJson(key, items);
      render();
      layers.close("quick");
      toast(ok ? "دسترسی سریع ذخیره شد" : "مرورگر اجازه ذخیره نداد. تغییر فقط تا بستن صفحه می ماند.");
    };
    $("quickCancel").onclick = function () {layers.close("quick");};
    $("quickReset").onclick = function () {draft = defaults.slice(); selectSlot(0); slots.children[0].focus();};
    dialog.onclick = function (e) {if (e.target === dialog) layers.close("quick");};
    dialog.addEventListener("keydown", function (event) {
      var direction = directionOf(event);
      var target = event.target;
      var inInput = target === input;
      if (event.key === "Tab") {
        var controls = navCandidates($("quickModal"));
        var next = controls.indexOf(target) + (event.shiftKey ? -1 : 1);
        controls[(next + controls.length) % controls.length].focus();
        event.preventDefault();
      } else if (inInput && (direction === "down" || isEnter(event))) {
        event.preventDefault();
        showResults();
        ($("quickResults").querySelector("button") || $("quickSave")).focus();
      } else if (inInput && (direction === "left" || direction === "right")) {
        return;
      } else if ($("quickResults").contains(target) && direction) {
        event.preventDefault();
        if (direction === "up") (target.previousElementSibling || $("quickSearch")).focus();
        else if (direction === "down") (target.nextElementSibling && target.nextElementSibling.tagName === "BUTTON" ? target.nextElementSibling : $("quickSave")).focus();
        else $("quickSave").focus();
      } else if (direction) {
        event.preventDefault();
        moveFocus(direction);
      }
      return;
    });
    input.oninput = function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(showResults, 120);
    };
    render();
  }

  function countryPicker(showTab) {
    var modal = $("countriesModal"), grid = $("countryGrid"), query = $("countryQuery");
    var results, page, perPage, previousFocus;
    var active = function () {return layers.top() === "countries";};
    function clean(s) {return normalize(s).replace(/[\s\u200c]/g,"");}
    function select(country) {
      layers.close("countries");
      showTab("country-" + country.code);
    }
    function draw() {
      var columns = window.innerWidth < 620 ? 2 : 3;
      var compact = window.innerHeight <= 540 && window.innerWidth <= 980;
      perPage = columns * (compact ? Math.max(2,Math.min(4,Math.floor((window.innerHeight-195)/54))) : 4);
      var pages = Math.ceil(results.length / perPage);
      page = Math.max(0,Math.min(page,pages-1));
      grid.textContent = "";
      results.slice(page*perPage, (page+1)*perPage).forEach(function (country) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "country";
        b.setAttribute("data-nav","");
        b.setAttribute("aria-label",country.title + "، " + fa(country.count) + " شبکه");
        b.setAttribute("aria-pressed",String(state.cat && state.cat.country === country.code));
        var flag = document.createElement("span");
        flag.className = "flag";
        flag.textContent = country.flag || country.code;
        flag.setAttribute("aria-hidden","true");
        var label = document.createElement("span");
        label.textContent = country.title;
        var count = document.createElement("small");
        count.textContent = fa(country.count);
        b.appendChild(flag); b.appendChild(label); b.appendChild(count);
        b.onclick = function () {select(country);};
        grid.appendChild(b);
      });
      $("countryCount").textContent = fa(results.length);
      setHidden($("countryEmpty"), results.length > 0);
      setHidden($("countryPager"),pages < 2);
      $("countryPage").textContent = fa(page+1) + " از " + fa(pages);
      $("countryPrev").disabled = page===0;
      $("countryNext").disabled = page>=pages-1;
    }
    function filter() {
      var q = clean(query.value);
      var exact = [], matches = [];
      (window.MowjCatalog || {countries:[]}).countries.forEach(function (c) {
        if (q && (clean(c.title)===q || c.code.toLowerCase()===q)) exact.push(c);
        else if (!q || clean(c.title).indexOf(q)!==-1 || clean(c.english).indexOf(q)!==-1) matches.push(c);
      });
      results = exact.concat(matches);
      page = 0;
      draw();
    }
    function change(delta) {
      page += delta; draw();
      if (grid.firstChild) grid.firstChild.focus();
    }
    function open() {
      if (!window.MowjCatalog) {toast("فهرست کشورها باز نشد. صفحه را دوباره باز کن."); return;}
      previousFocus = document.activeElement;
      query.value = "";
      setHidden(modal,false);
      layers.open("countries", function () {
        setHidden(modal,true);
        if (previousFocus && isVisible(previousFocus)) previousFocus.focus();
        else $("countriesTab").focus();
      });
      filter();
      if (state.cat && state.cat.country) {
        var index = results.findIndex(function (c) {return c.code === state.cat.country;});
        page = Math.floor(index / perPage);
        draw();
      }
      (grid.querySelector('[aria-pressed="true"]') || grid.firstChild || query).focus();
    }
    $("countriesTab").onclick = open;
    $("countryChange").onclick = open;
    $("countryClose").onclick = function () {layers.close("countries");};
    modal.onclick = function (e) {if (e.target === modal) layers.close("countries");};
    query.oninput = filter;
    $("countryPrev").onclick = function () {change(-1);};
    $("countryNext").onclick = function () {change(1);};
    window.addEventListener("resize",function () {
      if (!active()) return;
      var inGrid = grid.contains(document.activeElement);
      draw();
      if (inGrid && grid.firstChild) grid.firstChild.focus();
    });
    modal.addEventListener("keydown", function (event) {
      var dir = directionOf(event), target = event.target;
      if (event.key === "Tab") {
        var buttons = navCandidates(modal);
        var at = buttons.indexOf(target) + (event.shiftKey ? -1 : 1);
        buttons[(at+buttons.length)%buttons.length].focus();
      } else if (target === query && (dir === "down" || isEnter(event))) {
        if (isEnter(event) && results.length===1) select(results[0]);
        else if (grid.firstChild) grid.firstChild.focus();
      } else if (target === query && (dir === "left" || dir === "right")) {
        return;
      } else if (event.key === "PageDown" && !$("countryNext").disabled) change(1);
      else if (event.key === "PageUp" && !$("countryPrev").disabled) change(-1);
      else if (dir) moveFocus(dir);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
  }

  var lastPreview;
  window.MowjNavigation.showPreview = function (c) {
    if (c && c !== lastPreview) $("previewName").classList.toggle("alternate");
    lastPreview = c;
    $("previewName").textContent = c ? displayName(c) : "موج";
    $("previewMeta").textContent = c ? ["شبکه " + fa(c.num), c.group, c.quality ? fa(c.quality) + "p" : ""].filter(Boolean).join("   ·   ") : "تلویزیون زنده";
    setHidden($("tune").parentNode,!c);
    var pinned = c && ctx.isFavorite(c.id);
    ctx.setIcon($("pinIcon"), pinned ? "i-star-fill" : "i-star");
    $("pin").title = pinned ? "حذف از محبوب ها" : "افزودن به محبوب ها";
    $("pin").setAttribute("aria-label",$("pin").title);
    $("pin").classList.toggle("pinned",Boolean(pinned));
  };
  window.MowjPhone(ctx);
  quickAccess();
  countryPicker(showTab);
};
