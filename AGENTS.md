# AGENTS.md

Operational guide for fixing bugs and updating plugins in **Hover Zoom+** (Chrome, Firefox, and Edge MV3 browser extension, min v130).

## Hard rules (read first)

- **Plain classic-script JS only**: NO build step, NO npm/node_modules, NO test suite, NO linter, and **NO ES modules (`import`/`export`)** — content scripts share globals in classic script scope.
- **Cross-browser MV3 (Chrome / Firefox / Edge)**: Do not rely unconditionally on Chrome-only APIs (check `isChromiumBased` in `js/tools.js`), and **keep both `background.service_worker` and `background.scripts`** in `manifest.json` (`release.py` strips per browser).
- **Never hand-edit**: `CHANGELOG.md` (auto-generated) or vendored files (`js/hls.js`, `js/jszip.js`, `js/jquery-3.7.1.js`).
- **Always syntax-check** every edited `.js` file with `node --check <path>`.
- **Browser etiquette**: Never navigate or reload the user's browser tabs without asking first (reloading can trigger autoplay media or lose state).

## Where to look (task router)

| Task or symptom | Primary files |
|---|---|
| Viewer sizing, positioning, lock/zoom, keys, mouse, wheel, galleries, video/audio/HLS | `js/hoverzoom.js` |
| Playback of HLS/DASH playlists (best level, DASH to HLS conversion) | `js/streaming.js` + `js/hls.js` (both loaded on demand) |
| Page of a video/audio opened in a tab or window, gallery of the page | `html/viewer.html` + `js/viewer.js`, `html/gallery.html` + `js/gallery.js` |
| Site-specific preview broken or missing | `plugins/<site>.js`, **`plugins/*_a.js`** (all-sites embed/CDN plugins), `plugins/default.js` |
| Media blocked (403, hotlink, Referer, CORS) | `ruleset.json` (`declarativeNetRequest` header rules) |
| Cross-origin fetch, downloads, history, permissions, new tab/window, banlist | `js/background.js` |
| Option defaults, Options UI, toolbar popup | `js/common.js` (`factorySettings`), `js/options.js` (`optionPages`) + `html/options.html`, `html/popup.html` + `js/popup.js`, `js/ui.js` + `css/ui.css` (shared) |
| Option names & real semantics (many are negated!) | `_locales/en/messages.json` (`opt*` keys) |
| Domain matching, plugin registration, page-world shims | `manifest.json` |
| Packaging Chrome / Firefox / Edge release zips & `.crx`/`.xpi` | `release.py` (`release.cmd`), `.github/workflows/release.yml`, `.github/scripts/package_release.py` |

## Repo layout

- `js/hoverzoom.js` — All core preview behavior (~5k lines, single `loadHoverZoom()` closure). Most core bugs live here.
- `js/common.js` — Shared by content scripts, background and extension pages: `factorySettings` (single source of truth for option names/defaults), `actionKeys` (options holding an action key), `searchEngines`, `loadOptions()`, `sendOptions()`, `isExcludedSite()`. No DOM code here: helpers for extension pages go in `js/ui.js`.
- `js/ui.js` — Loaded by every extension page: `translatePage()` (`data-i18n`, `data-i18n-title`, `data-i18n-placeholder`, `data-i18n-label` attributes), `applyTheme()`, `loadStreamPlayer()`, `showStatus()`, action key selects, `saveOptions()`.
- `js/streaming.js` — `getBestHlsLevel()`, `playStream()` and the DASH to HLS conversion. With `js/hls.js` it is injected by the background script the first time a frame needs it (`loadStreaming` action), so pages that never play a playlist don't pay for it.
- `js/background.js` — MV3 service worker (Firefox background script): `ajaxGet`, `ajaxRequest`, `ajaxGetHeaders`, `downloadFile`, `downloadFileBlob`, `getPermissionsContains`, `addUrlToHistory`, `showPageAction`, `openTab`, `openViewTab`, `openViewWindow`, `openPageGallery`, `loadStreaming`, session/ban storage.
- `js/tools.js` — Loaded before `hoverzoom.js`: `isChromiumBased`, `qsa()`, async `chrome.storage` wrappers (`optionsStorage*`, `sessionStorage*`, `localStorage*`). Items of `chrome.storage.sync` are limited to 8 KB, so `optionsStorage*` split long lists (`excludedSites`, `excludedSites#1`…): never call `chrome.storage.sync` directly. All these wrappers return promises and take no callback.
- `js/findMatchingBracket.js` — Loaded **after** `hoverzoom.js`; provides `matchBracket()` wrapped by `hoverZoom.matchBracket()`/`matchBrackets()`.
- `plugins/` — Three tiers of plugins (each pushes onto global `hoverZoomPlugins`):
  1. `plugins/default.js` — Always loaded in core content script (direct image/video/playlist/audio links and `<video>`/`<audio>` tags).
  2. `plugins/*_a.js` — ~60 "all-sites" plugins loaded on `<all_urls>` (`all_frames: true`) for shared hosts/CDNs (e.g., `imgur_a.js`, `twitter_a.js`, `cloudflare_a.js`). **Check these when a URL is unexpectedly rewritten on another site.**
  3. `plugins/<site>.js` — Domain-matched entries in `manifest.json`. Multiple plugins can match the same domain (e.g., `reddit.com` loads `reddit.js`, `redgifs.js`, `clips.twitch.js`, etc.).
- `ruleset.json` — `declarativeNetRequest` `modifyHeaders` rules (Referer/Origin/CORS). `release.py` strips `Access-Control-Allow-Origin` and `Cross-Origin-Resource-Policy` for Firefox builds.
- `html/options.html` + `js/options.js`, `html/popup.html` + `js/popup.js` — Extension UI, without jQuery. Option rows are built by `js/options.js` from the `optionPages` table; the `id` of each control is the option name.
- `_locales/*/messages.json` — UI strings. **Always read `opt*` in `_locales/en/messages.json` before changing option logic**: several options are negated (e.g., `disableMouseWheelForVideo` = checked disables wheel seeking).
- `manifest.json` — Execution order for core `<all_urls>` content script: `jquery-3.7.1.js` → `tools.js` → `common.js` → `plugins/default.js` → `hoverzoom.js` → `findMatchingBracket.js`. Also exposes page-world shims in `web_accessible_resources` (`js/hoverZoomXHROpen.js`, `js/duckduckgoInjected.js`, `js/hoverZoomVintedFetch.js`, `js/hoverZoomPageHook.js`).
- **Vendored (do not edit)**: `js/hls.js` (HLS/DASH playback), `js/jszip.js` (pixiv, gallery of the page), `js/jquery-3.7.1.js`.

## Core architecture (`js/hoverzoom.js`)

### Key state (inside `loadHoverZoom()` unless noted)
- `hoverZoom.currentLink` (alias `hz.currentLink`) — jQuery object of the active `.hoverZoomLink`.
- `imgFullSize` — jQuery of the active `<img>` or `<video>` (or `images/spectrogram.png` `<img>` for standalone audio); `null` means nothing is displayed.
- `srcDetails` — Current source metadata: `url`, `audioUrl`, `audioMuted`, `subtitlesUrl`, `video`/`playlist`/`audio` flags, `naturalWidth`/`naturalHeight`, `naturalSrc` (URL the natural dims belong to).
- `hls` (module scope) — Active `Hls` instance for playlist playback.
- `viewerLocked`, `zoomFactor`, `zoomFactorSrc` — Lock mode state (`zoomFactorSrc` tracks which `naturalSrc` the current `zoomFactor` belongs to).
- `loading`, `lastScrollTime`, `options` (loaded from `factorySettings`), key-state flags (`actionKeyDown`, `fullZoomKeyDown`, `hideKeyDown`, `plusKeyDown`, `minusKeyDown`, `arrowUpKeyDown`, `arrowDownKeyDown`, `zoomSpeedFactor`).
- `currentSrcToken` — Monotonic counter incremented whenever a new source is scheduled/loaded so an older fade-out's `cleanupViewerState()` cannot wipe the new source.

### Lifecycle (5 steps)
1. **Scan**: `prepareImgLinks()` / `prepareImgLinksAsync()` runs enabled plugins (also triggered by `MutationObserver`, scroll, and clicks). Plugins call `imgLinksPrepared(links, name)` (adds `.hoverZoomLink`, skips links whose `hoverZoomSrc[0]` equals the thumbnail `src`, unescapes URLs, prepares captions) or call `hoverZoom.prepareLink(link, src)` lazily on hover.
2. **Hover**: `documentMouseMove()` finds `.hoverZoomLink` in target ancestry. If `!imgFullSize`, schedules `loadFullSizeImage()` after `displayDelay` / `displayDelayVideo` (0 ms with `actionKey`). If `imgFullSize` is already set, it only calls `posViewer()`.
3. **Load**: `loadFullSizeImage()` creates one of:
   - `<video>` (plus a hidden synced `<audio>` if `srcDetails.audioUrl` is set),
   - visible `<audio controls>` over `images/spectrogram.png` `<img>` (standalone audio),
   - `<video>` attached to `hls.js` (`srcDetails.playlist`), or
   - `<img>`.
4. **Display / Fallback**: On `load` (image) or `loadedmetadata`/`loadeddata` (video/HLS) → `srcFullSizeOnLoad()` / `displayFullSizeImage()` rebuilds `#hzViewer` children and fades in. On error → `srcFullSizeOnError()` advances `hoverZoomSrcIndex` to try the next candidate URL (unless `abortOnFirstError` is set).
5. **Layout**: `posViewer()` handles all sizing and positioning; re-runs on every `mousemove` over the same link.

### Viewer DOM (rebuilt fresh by `displayFullSizeImage()`)
- `#hzViewer` (appended to `document.body`, `hoverZoom.hzViewer`):
  - `#hzAbove` — caption/details row above media
  - `#hzContainer` (`hz.hzViewer.hzContainer`) — flex wrapper holding media + overlays (`#hzGallery`, `#hzPlaybackProgress`, `#hzMsg`)
  - `#hzBelow` — caption/details row below media
- `#hzLoader` (sibling on `document.body`) — loading spinner; while `#hzLoader.imgLoading` exists, `posViewer()` skips media sizing.

### Plugin data contract & URL conventions
Attach via `callback($(res), name)` (setting jQuery `.data()` keys) or `hoverZoom.prepareLink(link, src)`:

```js
// hoverZoom.prepareLink(link, src) — STRICT argument shapes:
hoverZoom.prepareLink($el, 'https://example.com/full.jpg');        // Single item -> hoverZoomSrc = [url]
hoverZoom.prepareLink($el, [['https://a.jpg'], ['https://b.jpg']]); // Gallery -> array of candidate-arrays!
// NEVER pass ['https://example.com/full.jpg'] — core treats strings as char arrays and loads ".../h"!
```

- jQuery `.data()` keys on targets: `hoverZoomSrc` (candidate URL array), `hoverZoomSrcIndex`, `hoverZoomAudioSrc`, `hoverZoomGallerySrc` (array of candidate arrays), `hoverZoomGalleryIndex`, `hoverZoomGalleryCaption`, `hoverZoomCaption`.
- **When to attach directly instead of `callback()` or `hoverZoom.prepareLink()`**: `imgLinksPrepared()` (`callback`) skips links whose `hoverZoomSrc[0]` equals the thumbnail `src` (breaking downscaled full-res and `blob:` images) and runs `deepUnescape()` (corrupting `%`-encoded signed query params such as `%23thumbnail` → `#thumbnail`). Meanwhile, `hoverZoom.prepareLink($el, src)` treats any array as `hoverZoomGallerySrc`, so it cannot pass a single-image fallback list `[fullUrl, rawUrl]`. In those cases, set `data.hoverZoomSrc = srcs`, `data.hoverZoomSrcIndex = 0`, add `.hoverZoomLink` directly, and call `hoverZoom.displayPicFromElement($el)` on hover.
- Multi-stream URL syntax (parsed by `getVideoAudioSubtitlesFromUrl()`; `.video`/`.audio`/`.m3u8`/`.mpd` suffixes also force media-type detection when a URL has no extension):
  ```
  videourl.video[_audiourl(.audio|.audiomuted)][_subtitlesurl.subtitles]
  ```
- Special case: `v.redd.it/<id>` URLs are rewritten to `HLSPlaylist.m3u8` via `hls.js` (muxed video+audio so native controls work).

## Invariants and gotchas

### Sizing, video, and HLS
- **`<video>` has no `naturalWidth`/`naturalHeight`**: Never size the viewer from live `videoWidth`/`videoHeight` (ABR/seek rebuffers change decoded size and make the viewer jump). Always use `srcDetails.naturalWidth`/`naturalHeight`, sampled once per `srcDetails.naturalSrc` via `getVideoNaturalSize()` / `getBestHlsLevel()` (highest resolution, bitrate tie-break).
- **`hls.js` level control**: `hls.loadLevel = i` pins `manualLevel` persistently (and sets start level); `hls.currentLevel = i` also flushes the buffer immediately. With `autoStartLoad: false`, pick the best level in `Hls.Events.MANIFEST_PARSED`, set `hls.loadLevel`, then call `hls.startLoad()`. Rendition metadata is in `hls.levels[i].{width,height,bitrate}`.
- **`posViewer()` step order (do not reorder)**:
  1. Reset media and `#hzViewer` to `width:auto; height:auto`.
  2. Sample `srcDetails.naturalWidth`/`naturalHeight` (once per `naturalSrc`).
  3. If `viewerLocked && zoomFactorSrc !== srcDetails.naturalSrc`, refit `zoomFactor = min(1, availW/naturalW, availH/naturalH)` and stamp `zoomFactorSrc` (so rotating a gallery while locked fits the new item; wheel zoom on the same source never refits).
  4. Apply **one** width mode: `viewerLocked` (`naturalW * zoomFactor`) → `fullZoomKeyDown` (window width) → `mouseUnderlap || viewerLocked` (capped to window) → else fit beside cursor.
  5. Clamp height → `adjustCaptionMiscellaneousDetails()` → clamp position (or `position:fixed` center when `centerImages || viewerLocked`).
- **Display modes**: `mouseUnderlap` (default on) allows preview under cursor; `viewerLocked` (`lockImageKey` or `autoLockImages`, both must stamp `zoomFactorSrc`) fixes/centers `#hzViewer`, enables wheel zoom and panning via `panLockedViewer()` (`transform: translate(...)`); `fullZoomKeyDown` fills window width and freezes `documentMouseMove()`.

### Input, wheel, click-through, and closing
- **Action key codes**: Positive integers = `event.which` key codes; negative integers = mouse buttons (`-1` right-hold, `-2` middle-hold, `-3` right short, `-4` middle short). Dispatch flows through `mouseAction()`, `options.mouseClickHoldTime`, and `preventDefaultMouseAction()` (`contextmenu`/`auxclick`).
- **Wheel precedence (`documentOnMouseWheel`, non-passive `window` listener)**: Calls `preventDefault()` whenever handled. Exact branch order:
  1. Gallery navigation (`options.galleriesMouseWheel`, **skipped while `viewerLocked`**).
  2. Zoom (`viewerLocked`).
  3. Video seek by `options.videoPositionStep` seconds (skipped if `options.disableMouseWheelForVideo` is true).
  Note: `prevImgKey`/`nextImgKey` also rotate galleries (`rotateGalleryImg`) or seek videos (`changeVideoPosition`).
- **Click-through**: `#hzViewer`'s click handler forwards clicks to `hz.currentLink` (viewer only sets `pointer-events: auto` while locked or cursor-hidden). **Exception**: clicks whose `event.target.tagName === 'VIDEO'` are NOT forwarded so native pause/play controls don't open the underlying post.
- **Closing & `currentSrcToken`**: Always increment `currentSrcToken` when scheduling/loading a new source so an in-flight fade-out doesn't wipe it. Gallery image→image swaps reuse `imgFullSize` (change `src`); media-type changes recreate it (`removeMedias()` + `loadFullSizeImage()`).
- **Never pass `closeHoverZoomViewer` bare to jQuery `.on()`**: jQuery passes `event` as the first arg (`now`), making it truthy and bypassing `!now && viewerLocked` (e.g., killing locked previews on tab switch). Always wrap: `() => closeHoverZoomViewer()`.
- **Diagnostic — hover silently does nothing** (no loader, no network request, viewer hidden): Suspect a stuck non-null `imgFullSize` (a close/cancel path hid/emptied the viewer without running `removeMedias()`/`cleanupViewerState()`), which traps `documentMouseMove()` in its `else { posViewer(); }` branch until navigation.

### Plugins and Options UI
- **Outermost `.hoverZoomLink` wins**: `documentMouseMove()` builds `target.parents('.hoverZoomLink').add(target)`. jQuery `.add()` returns document order, so `.data()` reads the **outermost** ancestor. Never tag an outer wrapper with a generic source if inner elements need distinct previews.
- **Plugin boilerplate, state, and delegated listeners**: Always register at top level with `var hoverZoomPlugins = hoverZoomPlugins || []; hoverZoomPlugins.push({ ... });` — never wrap a plugin in an IIFE with `globalThis`/`window.hoverZoomPlugins`. Store caches that must survive repeated scans directly on the plugin object (accessed via `this` inside `prepareImgLinks`). Because `prepareImgLinks()` runs repeatedly on clicks, scrolls, and DOM mutations (`prepareImgLinksAsync()`), bind delegated `document` handlers with a namespaced jQuery event (e.g., `$(document).off('mouseover.hzSite').on('mouseover.hzSite', ...)`) instead of adding an `initialized` flag or stacking listeners.
- **No top-level DOM/site side effects in `plugins/*.js`**: `js/options.js` (`loadPlugins()`) injects every plugin listed in `manifest.json` into `html/options.html` to build the Plugins tab. Keep all site/DOM logic inside `prepareImgLinks`.
- **Cookies vs. CORS in plugin fetches**: Use `chrome.runtime.sendMessage({action: 'ajaxGet' | 'ajaxRequest', ...})` for cross-origin requests. Use direct same-origin `fetch(url, {credentials: 'include'})` from the content script when the endpoint requires `SameSite=Lax` session cookies (background fetches have a foreign origin and omit them). Prefer direct same-origin `fetch()` over adding a `MAIN`-world / `web_accessible_resources` fetch/XHR hook — reserve page-world hooks for APIs that genuinely cannot be replayed from the isolated content script, and always load them from external `web_accessible_resources` scripts (e.g., `injectPageHook()` in `js/tools.js`, guarded on the plugin object) rather than inline `<script>` elements (which fail under nonce CSP and Trusted Types).
- **Hover-resolved SPA plugins**: Clear any `resolved` `WeakSet`/cache whenever `location.href` changes, or elements reused across SPA routes leak stale media. Do not pre-tag thumbnails that require async full-res resolution with the thumbnail URL on scan, because `documentMouseMove()` checks `if (!imgFullSize)` and locks onto the thumbnail preview before the async upgrade finishes.
- **Adding a new option**: Update all three places: (1) `factorySettings` in `js/common.js`, (2) an item of the `optionPages` table in `js/options.js` (row, saving, reset and search are automatic), and (3) `opt*` strings in `_locales/en/messages.json`. A new action key is also listed in `actionKeys` in `js/common.js`; the Options page, the popup and the help panel (`?` while the viewer is open) read it from there.
- **Media that failed to load are remembered** (`failedUrl`, until the mouse leaves the link): don't request them again on every mouse move.
- **Debug logging gotcha**: `init()` overwrites the top-level `debug` flag with `options.debug` (Options → Advanced → Enable debug) once storage loads. Editing `debug = true` at the top of `js/hoverzoom.js` only keeps `Logger()` active (bound at parse time), while `cLog`/`cTime*` and `new Hls({debug})` revert to `options.debug`.

## Development and verification workflow

1. **Syntax check**: Run `node --check <file>` on every modified `.js` file (and validate JSON syntax if editing `manifest.json`, `ruleset.json`, or `_locales/*/messages.json`).
2. **Reload extension**: The extension is loaded unpacked from this repo. Ask the user to reload it in `chrome://extensions`, then **ask before reloading/re-navigating** the target tab (content scripts only re-inject on navigation).
3. **Live debugging via OMP Browser Relay**:
   - Content scripts run in an **isolated world**: page `evaluate` cannot read `hoverZoom`, `imgFullSize`, or plugin closures.
   - **Probe via DOM instead**: inspect `#hzViewer` (`getBoundingClientRect()`, `style`), `#hzViewer video` (`videoWidth`, `videoHeight`, `currentTime`, `style.width`), `#hzContainer`, `#hzLoader`. Stash element references in a main-world global to detect when `displayFullSizeImage()` rebuilds `#hzContainer`/`<video>` (node identity changes).
4. **Hover reproduction checklist** (run in **one uninterrupted browser call** — any real mouse movement by the user closes the preview):
   1. Query `.hoverZoomLink` elements and pick one with a non-zero `getBoundingClientRect()`.
   2. `page.mouse.move()` to its center.
   3. Wait `displayDelay` (100 ms) or `displayDelayVideo` (500 ms) + media load (poll for `#hzViewer img` `complete` or `#hzViewer video` `videoWidth > 0`).
   4. Keep the pointer inside that element's rect for follow-up moves or `page.mouse.wheel({deltaY})` (moving off the link or left-clicking page background closes/cancels the preview).

## Site-specific notes

> Skip this section unless working on the named plugin.

### Instagram (`plugins/instagram.js`)
- **`/api/v1/` REST endpoints are retired**: Every call returns a 404 HTML `not-logged-in` wall (even Instagram's own web client's `feed/reels_media` calls 404). Plain posts silently fall back to the page's own `<img>`. Before blaming DOM selectors when hover does nothing, replay the exact request from page `evaluate` on `instagram.com` to inspect status/shape.
- **Stories & highlights**: Served inside the HTML of `/stories/highlights/<id>/` and `/stories/<username>/` (requires an HTML `accept: text/html…` header; live DOM strips those `<script>` tags after Comet boots). Pre-filter `<script>` blocks on `xdt_api__v1__feed__reels_media` before `JSON.parse`, and match the target reel by `node.id` / `node.user` (connections include adjacent preloaded reels). `/stories/<username>/` accepts usernames directly (no `pk` lookup needed).
- **GraphQL replay** (for data not embedded in HTML): Extract `fb_dtsg` (`["DTSGInitialData",[],{"token":…}`) and `lsd` (`["LSD",[],{"token":…}`) from page HTML, then `POST /api/graphql` (`fb_dtsg`, `lsd`, `doc_id`, `variables`, `__a=1&__d=www`, `__user=0`, `x-ig-app-id`). Relay queries require their pinned `__relay_internal__pv__*` flags — capture them via `page.on('request')`. `PolarisProfilePageContentQuery` requires numeric `pk` (not username) and returns 1080px `hd_profile_pic_url_info.url`; profiles are reachable at `/<pk>/` and expose `"profile_id":"<pk>"`.
- **URLs, shortcodes & throttling**: CDN URLs are `oh`-signed (size params `stp`/`ig_cache_key` cannot be rewritten). Media ID = first 11 chars of any shortcode decoded in base-64 (`mediaId()`). Private accounts use 29–39 char codes and client-rendered shells without `og:` meta. Burst probing triggers 404 walls indistinguishable from missing IDs — pace requests and include a known-good control ID.
- **Live test profiles**: `paperboyo`, `liminalsp3ces`, `github`.
- **Known unfixed issue**: "Followed by" facepile chips share one `<a href="/…/followers/…">` ancestor (outermost `.hoverZoomLink` wins), so all 3 avatars zoom the same 150×150 image. Fix requires tagging the 32px `role="button"`/`role="link"` wrappers instead and resolving full-size avatars via `hd_profile_pic_url_info`.

### Gemini (`plugins/gemini.js`)
- `plugins/google_a.js` handles pathname-scoped `=s0` rewriting (preserving `?authuser=...`) and bare `/gg/`/`/rd-` paths, while `plugins/gemini.js` handles Gemini-specific `blob:https://gemini.google.com/` URLs, already-`=s0` downscaled thumbnails, card overlays (`[data-test-id="image-card"]`, `button.image-button`), and skipping `.generated-image-controls` and lightbox dialogs.

### ChatGPT (`plugins/chatgpt.js`)
- `/images/` cards often render signed Estuary `#thumbnail` URLs (`/backend-api/estuary/content?id=file_...%23thumbnail&sig=...`); `sig` covers `id`, so `%23thumbnail` cannot be stripped and must not pass through `deepUnescape()`. Full-resolution signed URLs come from same-origin `GET /backend-api/my/recent/image_gen?limit=50` authenticated with the Bearer token (and optional `Chatgpt-Account-Id`) from `GET /api/auth/session` (`credentials: 'include'`). Chat images already render full-res Estuary, `oaiusercontent.com`, or `blob:` URLs downscaled by CSS.

### Twitter / X (`plugins/twitter.js`, `plugins/twitter_a.js`)
- **React wipes `a.className` on hover**: Hovering `a[href*="/status/"]` on `x.com` triggers React to replace the entire `class` attribute (toggling `r-1peqgm7`), deleting `hoverZoomLink`. `plugins/twitter.js` restores `hoverZoomLink` in a capture-phase `mousemove` listener on `document` before core's bubble-phase `documentMouseMove`.
- **Media-grid `<img>` inside `<a>`**: On `f=media` / `/<user>/media`, `<img>` is a descendant of `<a href*="/status/">` and is the direct mouse hit target. Never let `urlReplace` tag status-tile `<img>`s or `*_video_thumb/` URLs with `.hoverZoomLink`, or hover will immediately load the static thumbnail and block async video/album resolution.
- **GIFs and albums**: GIFs link to `/photo/1` with `tweet_video_thumb/` `<img>`s; album tiles render a single `/photo/1` (or `/video/1`) `<a>` with a corner `<svg>` stacked-cards icon. Both must resolve via `hoverZoomTweetMedia` (`cdn.syndication.twimg.com/tweet-result`) rather than being treated as complete single photos from the DOM.

## Updating this file

Keep this file a **living document**, updated in the same change as code that alters architecture or reveals a durable gotcha:
- **Update immediately** when files, symbols, DOM IDs, options, or workflows change — correct or delete stale facts instead of appending contradictions.
- **Only add** non-obvious, reusable facts/invariants/recipes (use stable symbol names, never line numbers). Put site-specific discoveries under `## Site-specific notes`.
- **Never add** task-specific narratives, dead-end experiment logs, or things obvious from reading the code.
