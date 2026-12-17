# Mowj TV

[Open the live app](https://meyshad.github.io/MowjTV/)

موج یک رابط فارسی، استاتیک و سازگار با ریموت برای مرور و پخش شبکه‌های IPTV در مرورگر تلویزیون است. هستهٔ پروژه به بک‌اند، دیتابیس یا پروکسی نیاز ندارد و برای تلویزیون‌های Samsung، از جمله سری AU، بهینه شده است.

> Mowj TV is a lightweight, RTL, remote-friendly IPTV web client. The static release ships a snapshot of IPTV-ORG's public lists and plays streams directly. The optional [PHP deployment](hosting/gem/README.md) can relay any channel in the bundled catalog when direct playback fails.

## Features

- An emerald focus outline, a preview of the selected channel and full rows sized to fit the screen
- Browse by country, topic or region. Search countries in Persian or English and change the selected country from the list header
- Six editable shortcuts, favorites and the 30 most recently played channels are saved in the current browser
- Playable-first lists: channels that played on this connection move to the top, and channels that usually fail here are dimmed, moved to the end and skipped by CH+/CH-
- Built for TV browsers: nothing scrolls inside the page; the channel list turns whole pages with large buttons (or by walking past the last row), and every category is visible at once, so both the D-pad and a remote-controlled pointer work well
- Hands-free fullscreen: after 30 seconds of playback with no key, pointer, click, wheel or touch, the channel goes fullscreen (never while a menu is open, paused or failed; leaving fullscreen starts a fresh 30 seconds)
- Full D-pad navigation with one high-contrast focus style, Back-key handling, number keys to jump to a channel, and CH+/CH- or Up/Down to zap in fullscreen
- Data-saving playback: automatic quality is capped at 480p; a higher quality can be chosen from the quality menu and is remembered
- Cautious adaptive bitrate tuned for slow, unstable connections, with bounded reconnects and no download while paused or hidden
- A short playlist check when the remote rests on a channel. The optional scan checks up to 200 channels per press. Both the check and the player try up to four sources per channel, and a playlist response alone does not guarantee playback
- Works on any host, even where GitHub is blocked: the page, hls.js, the font, the channel lists and 64px WebP logos (about 1-2 KB each) all ship with the site; only the video streams come from each channel's own server
- Persian, Turkey, sports, music, kids and documentary merge new IPTV-ORG URLs with bundled alternatives by exact channel and feed ID. After a 4.5-second timeout the app uses the bundled copy and skips online refreshes for a day. Large lists always load from the same host as the app
- The build filters HTTP-only links, known CORS locks, DASH and custom header requirements. Reachability still depends on the viewer’s connection and browser
- Channel lists are cached until the data changes: opening the app costs one small version check, and an old cached list is never shown after an update
- `npm run refresh-data` (and a weekly GitHub Action) refreshes the lists and logos and rebuilds the package
- Responsive layout for TVs, desktops and phones
- On phones, tap fullscreen for landscape playback. The player requests hidden browser controls and locks orientation where supported. It uses native video fullscreen on WebKit-only devices or rotates the in-page player when needed. Toggle picture fit to show cropped edges. Automatic rotation stays unlocked.

## Quick Start

For conventional static hosting, extract [`release/tv.zip`](./release/tv.zip) into the public root of your server (for example `public_html`) and open `/tv/`; the domain root also redirects there. See [DEPLOY.md](./DEPLOY.md) for detailed instructions, or [DEPLOY.fa.md](./DEPLOY.fa.md) for steps in Persian.

You can also serve `public/tv/` directly from any HTTPS-enabled static web server without a build step. For local development:

```bash
npm ci
npm run dev
```

To validate the project:

```bash
npm test
npm run lint
```

## Project Structure

- `public/tv/`: the primary, standalone TV interface
- `app/`: the entry page that redirects visitors to `/tv/`
- `tests/`: build, compatibility, behavior, and output-size checks
- `scripts/build-data.mjs`: combines the IPTV-ORG playlists with its full streams API at build time, keeps compatible candidates as compact JSON in `public/tv/data/` (with `index.json` naming the data version) and builds the logos in `public/tv/logos/`
- `scripts/persian.m3u` contains additional Persian sources from [IPTV Iran](https://github.com/shayanline/iptv-iran). Keep the exact feed ID when adding alternatives. Check the media playlist, segment response, codec and cross-origin access before preferring a URL.
- `scripts/build-release.mjs`: builds `release/` (the site, a root redirect to `tv/`, and `tv.zip`)
- `release/`: the ready-to-upload hosting package

## Data, Privacy, and Limitations

Channel lists come from [IPTV-ORG](https://github.com/iptv-org/iptv) and are bundled when the package is built; playback connects directly to each channel's stream host. This repository and the Mowj TV website do not store video files. Channel names, logos, and programming remain the property of their respective owners.

Streams may fail because of CORS restrictions, regional limitations, DRM, unsupported codecs, insecure HTTP sources, or unavailable upstream servers. Shortcuts, viewing history, favorites, availability results, settings, and playlist caches stay in the current browser's local storage. Online playlist refreshes and requests to stream hosts expose the viewer’s IP address and standard browser metadata to those services.

Mowj TV does not bypass DRM, payments, authentication, or access restrictions. Only watch streams you are authorized to access. The project is independent and is not affiliated with or endorsed by Samsung or IPTV-ORG. [PROXY.md](./PROXY.md) provides security guidance only; the project does not include a ready-to-use streaming proxy.

## Contributing and License

Issues and pull requests are welcome. Run `npm test` and `npm run lint` before submitting a change. Report security concerns according to [SECURITY.md](./SECURITY.md).

Mowj TV is released under the [MIT License](./LICENSE). Third-party licenses and attribution are listed in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
