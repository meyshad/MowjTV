# Mowj TV

[Watch on GitHub Pages](https://meyshad.github.io/MowjTV/) · [Download the static site](https://github.com/meyshad/MowjTV/raw/refs/heads/main/release/tv.zip) · [Persian installation guide](DEPLOY.fa.md)

موج یک پخش کننده فارسی برای تماشای شبکه های تلویزیونی در مرورگر تلویزیون، موبایل و کامپیوتر است. در نسخه گیت هاب، پخش مستقیم است و در نسخه مجهز به پروکسی، اگر اتصال مستقیم برقرار نشود، پخش از طریق سرور امتحان می شود.

Mowj TV is a Persian, right-to-left IPTV player designed for TV remotes, touchscreens and keyboards. Browse the bundled [IPTV-ORG](https://github.com/iptv-org/iptv) catalog, pick a channel and press OK to play.

## Features

- **Find a channel.** Browse by country, region or topic, including cooking. Search countries in Persian or English. The browser tab shows the channel name during playback.
- **Personalize the home screen.** Edit six shortcuts, including GZT and GEM Food by default. Favorites, recent channels and playback settings stay in the current browser.
- **Use a TV remote.** Navigate with the D-pad, enter a channel number or use CH+ and CH-. Press OK again for fullscreen and Back to leave. On TVs and desktops, playback expands after 30 seconds without input.
- **Watch on a phone.** Rotate during playback or tap fullscreen for landscape viewing. Use the picture fit control to see cropped edges. Orientation lock and hidden browser controls depend on device support.
- **Control data use.** When several HLS qualities are available, automatic mode starts low and targets up to 480p. The player uses the lowest available quality if all options exceed that limit. A single 720p or 1080p stream still consumes its original bandwidth.
- **Check availability.** The button above the list checks up to 200 channels per run. A playlist response does not guarantee playback. Channels that played successfully on this device are prioritized.

## Which version should I use?

| Version | Playback | Requirements |
| --- | --- | --- |
| [GitHub Pages](https://meyshad.github.io/MowjTV/) and [static ZIP](release/tv.zip) | Direct playback with alternative sources where available | Static HTTPS hosting. Includes Vazirmatn and hls.js. |
| [Optional PHP deployment](hosting/gem/README.md) | Direct playback first, then a server relay for bundled channels. The loading animation adds a server icon during fallback. | Configured PHP host with cURL, outbound HTTPS and sufficient transfer allowance. |

The PHP relay forwards video at its source quality. It consumes host bandwidth and cannot repair an offline source or convert video to a lower resolution. The licensed site font, generated PHP configuration and relay signing key are excluded from the public package. See the [proxy guide](PROXY.md) before deploying a relay.

## Quick Start

**Static hosting.** Extract [release/tv.zip](release/tv.zip) into your web root and open `/tv/`. The included root page redirects to `tv/`. If your domain already has a homepage, upload only the `tv/` folder. See the [deployment guide](DEPLOY.md) for permissions and remote controls.

**Local preview.** From the repository root, serve the standalone player and open [localhost:8000/tv/](http://localhost:8000/tv/).

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

**Development.** Use Node.js 22.13 or newer. Install PHP 8.3+ for the relay tests and the `zip` command for packaging.

```bash
npm ci
npm run dev
```

Run the build and browser compatibility checks before the full suite, which also covers phone rotation and the relay.

```bash
npm test
node --test tests/*.test.mjs
npm run lint
```

## Publishing and channel updates

Edit the player in [public/tv/](public/tv/). Run `npm run build-release` to regenerate the static folder and ZIP before committing. Run `npm run refresh-data` to fetch channel data and logos and rebuild the package.

[Publish Mowj TV](https://github.com/meyshad/MowjTV/actions/workflows/refresh-data.yml) builds the site from `main` when the player, packaging script, license, third-party notices or workflow changes. It publishes the static files to `gh-pages`, where the root redirects to `tv/`. The weekly job also refreshes the catalog and logos. For a manual deployment without fetching new data, clear the refresh checkbox in **Run workflow**.

GitHub Pages updates independently of any self-hosted copy. After a catalog change, rebuild the [PHP overlay](hosting/gem/README.md) to keep its channel routes in sync.

## Data and privacy

Channel lists are bundled with the app. Selected categories can also refresh online. Additional Persian sources in [scripts/persian.m3u](scripts/persian.m3u) come from [IPTV Iran](https://github.com/shayanline/iptv-iran). Keep exact channel and feed IDs when adding alternatives.

The browser stores shortcuts, history, favorites, availability results, preferences and playlist caches locally. Direct requests share the viewer's IP address and browser metadata with the contacted service. During relay playback, the hosting server also receives the viewer's requests. The repository contains no recordings.

Availability depends on the network, region, browser codecs, CORS policy and stream provider. Watch only streams you are authorized to access. Channel names, logos and programs belong to their owners. Mowj TV is independent of Samsung and IPTV-ORG.

## Contributing and license

Issues and pull requests are welcome. Follow the [security policy](SECURITY.md) for private vulnerability reports. The project uses the [MIT License](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for bundled libraries, fonts and attribution.
