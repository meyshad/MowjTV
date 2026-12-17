# Static Hosting Deployment

`public/tv/` is the primary standalone site, while `release/tv/` is the packaged version prepared for conventional hosting.

## Uploading the Site

Everything the app needs ships in the package: the page, the player library (hls.js), the font, the icons, the channel lists and the channel logos. Only the video streams come from each channel's own server.

1. Upload `release/tv.zip` to the public root of your hosting account, usually `public_html`.
2. Extract it there. You should then have `public_html/index.html` and `public_html/tv/index.html`.
3. Open `https://your-domain.com/tv/` in the TV browser. Opening the domain root also works: the small `index.html` sends visitors to `tv/`.

If the host answers "403 Forbidden", check that folders have permission 755 and files 644, and that `public_html/tv/index.html` exists. The package already uses these permissions, but some upload tools change them. If your domain root already has its own `index.html`, skip the one from the package and open `/tv/` directly.

The site does not require PHP, a database, Node.js, or custom server configuration. The host only needs to serve static files over HTTPS.

Step-by-step instructions in Persian are in [DEPLOY.fa.md](./DEPLOY.fa.md).

The [GitHub Pages site](https://meyshad.github.io/MowjTV/) uses the same layout as the static package. The root redirects to `tv/`. The [publishing workflow](.github/workflows/refresh-data.yml) rebuilds the site on changes to the player or packaging inputs on `main` and updates the `gh-pages` branch. The optional [PHP relay](hosting/gem/README.md) runs only on a separately configured host.

### Refreshing the channel data

The channel lists and logos are a snapshot. To update them, run:

```bash
npm run refresh-data
```

This downloads the IPTV-ORG playlists, filters out incompatible sources, fetches new or changed logos and rebuilds `release/tv.zip`. The same workflow refreshes the catalog weekly. For static hosting, extract the updated package over your existing site. For PHP hosting, rebuild the relay routes as well.

## TV Remote Controls

- Up/Down: move through the channel list (walking past the first or last row turns the page); in fullscreen, previous/next channel
- Page buttons under the list: show the previous or next page of channels; they also work with a TV pointer or a mouse wheel
- Left/Right: move between the category sidebar, the channel list, the player and the controls
- Up/Down in the sidebar: move through the categories; walking past the last one on a page turns the sidebar's page
- OK/Enter: play the focused channel; on the channel that is already playing, open fullscreen
- 0-9: type a channel number to jump to it
- CH+/CH-: next/previous channel
- Play/Pause media keys: pause or resume (pausing stops all downloading)
- Back: close a menu or dialog, leave fullscreen, or return from the list or the player to the category sidebar; in the sidebar the TV's normal Back behaviour is kept

## Playback Behavior

Channel lists come from IPTV-ORG and are bundled with the site when the package is built, while each stream is delivered by its own upstream host. A channel may fail because its stream is offline, region-restricted, blocked by CORS, or served over insecure HTTP. These are upstream limitations that a fully static site cannot bypass. Channels whose links can never work in a browser on an HTTPS site (HTTP-only links, hosts that only allow their own website through CORS, and links that need a custom Referer or User-Agent) are removed when the package is built, and the information button above the list shows how many were removed.

On TVs and desktops, the player enters fullscreen after 30 seconds of uninterrupted playback without input. Back exits fullscreen. On a phone, turn the device sideways during playback or tap fullscreen to request landscape mode. Browser support varies.

Automatic quality is capped at 480p. When a channel offers several renditions the player starts low and climbs to the cap only when the connection allows it, and it lowers the cap for the session after a long stall. Viewers can pick 720p or 1080p from the quality menu; the choice is saved and applied to every channel that offers it. Channels that only publish one high-quality rendition are marked as data-heavy.

When the remote rests on a channel, the player can check its playlist. The check button above the list tests up to 200 channels without recent results per run. A playlist can respond even when its video segments are unavailable.

Results are stored per device and order every list: channels that played on this connection in the last two weeks come first, channels with no result keep the playlist order, and channels that usually fail here are dimmed, sorted last and skipped by CH+/CH-. A hard failure (such as 404 or 403) keeps a channel at the bottom for a week; repeated "no answer" results keep it there for three days, while a single one after recent successes does not move it. The order is applied when a list opens or after a check, never while the cursor is on it, and channel numbers follow the order on screen. Failed sources fall through to the channel's other sources, reconnects use increasing delays and stop after a few attempts, and permanent errors such as 404 or 403 are never retried automatically.

Selected categories can refresh online using IPTV-ORG playlists. The player can show the bundled list while a fresh copy is fetched for later use. The information button shows which source was used. The country picker and default shortcuts are generated from the bundled snapshot in `tv/data/navigation.js`.

The bundled lists are JSON files (`tv/data/*.json`), which every static host serves correctly. The app first reads the small `tv/data/index.json`; a list cached in the browser is reused only while its data version matches, and list URLs carry the version so no cache can serve an old file. If a list cannot be read, the app shows the file name and the reason (for example "HTTP 404") with a Retry button. Browsers without `fetch` use `XMLHttpRequest`.

Opening `tv/index.html` straight from a disk (`file://`) does not work in most browsers, which refuse to read local files from a page; always serve the folder from a web server.

The static site plays video directly from upstream servers. Only watch streams you are authorized to access. See [README.md](README.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for licensing and attribution.
