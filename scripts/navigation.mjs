// Build the TV picker and six launch tiles from the same feeds as all.json.
// Region names are resolved here because many TV browsers lack Intl.DisplayNames.
const preferred = ["IR","TR","AF","US","UK","DE","FR","CA","AE","TJ","IN","IT"];
const shortcuts = ["GZT.tr","IranInternational.uk","PMC.ae","GEMFood.tr","NavahangTV.fi","PersianaCinema.fr"];
const labels = {
  US: "آمریکا", UK: "بریتانیا", AE: "امارات", MO: "ماکائو", HK: "هنگ کنگ",
  ZA: "آفریقای جنوبی", PS: "فلسطین", AZ: "آذربایجان",
};
const aliases = {
  US: "ایالات متحده usa america", UK: "انگلیس انگلستان gb england",
  AE: "امارات متحده عربی uae", TR: "turkey turkiye türkiye",
  AZ: "جمهوری آذربایجان", NL: "holland", KR: "south korea",
};

export function buildNavigation(rows) {
  const fa = new Intl.DisplayNames("fa", { type: "region" });
  const en = new Intl.DisplayNames("en", { type: "region" });
  const counts = new Map();
  const tiles = new Map();
  for (const row of rows) {
    const base = row[0].split("@")[0];
    const code = base.match(/\.([a-z]{2})$/i)?.[1].toUpperCase();
    if (code) counts.set(code, (counts.get(code) || 0) + 1);
    if (shortcuts.includes(base) && !tiles.has(base)) tiles.set(base, row);
  }
  const countries = Array.from(counts, ([code, count]) => {
    const iso = code === "UK" ? "GB" : code;
    const title = labels[code] || fa.of(iso).replace(/[\u064b-\u065f\u0670]/g, "").replace(/\u200c/g, " ");
    const flag = String.fromCodePoint(...Array.from(iso, letter => letter.charCodeAt(0) + 127397));
    return { code, title, flag, english: [en.of(iso), aliases[code]].filter(Boolean).join(" "), count };
  });
  const rank = code => preferred.includes(code) ? preferred.indexOf(code) : preferred.length;
  countries.sort((a,b) => rank(a.code) - rank(b.code) || a.title.localeCompare(b.title,"fa"));
  return { countries, shortcuts: shortcuts.map(id => tiles.get(id)).filter(Boolean) };
}

export function navigationScript(rows) {
  const json = JSON.stringify(buildNavigation(rows)).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return "window.MowjCatalog=" + json + ";\n";
}
