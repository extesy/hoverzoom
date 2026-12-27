# AGENTS.md

Operational guide for fixing bugs and updating plugins in **Hover Zoom+** (Chrome, Firefox, and Edge MV3 browser extension, min Chrome/Edge 156, Firefox 153.0).

## Hard rules (read first)

- **Plain classic-script JS only**: NO build step, NO npm/node_modules, NO test suite, NO linter, and **NO ES modules (`import`/`export`)** — content scripts share globals in classic script scope.
- **Cross-browser MV3 (Chrome / Firefox / Edge)**: Do not rely unconditionally on Chrome-only APIs (check `isChromiumBased` in `js/tools.js`), and **keep both `background.service_worker` and `background.scripts`** in `manifest.json` (`release.py` strips per browser).
- **Never hand-edit**: `CHANGELOG.md` (auto-generated) or vendored files (`js/hls.js`, `js/jszip.js`, `js/jquery-4.1.0.js`).
- **Follow existing patterns; never add core workarounds for plugins**: Before inventing a new mechanism or adding APIs/hooks to `js/hoverzoom.js` for a single plugin, check how existing plugins (e.g., `plugins/twitter.js`, `plugins/instagram.js`) solve the same problem and match that pattern. For async galleries/media, wait for resolution on hover before calling `hoverZoom.displayPicFromElement()` (with thumbnail fallback on failure) instead of pre-tagging thumbnails and adding core plumbing to mutate an already-open viewer.
- **Always syntax-check** every edited `.js` file with `node --check <path>`.
- **Browser etiquette**: Never navigate or reload the user's browser tabs without asking first.
- **Keep this file a living document**: Update `AGENTS.md` in the same change as code that alters architecture or reveals a durable gotcha:
  - **Update immediately** when files, symbols, DOM IDs, options, or workflows change; correct or delete stale facts.
  - **Only add** non-obvious, reusable facts/invariants/recipes (use stable symbol names, never line numbers). Put site-specific discoveries in `.agents/references/site-notes.md`.
  - **Never add** task-specific narratives, dead-end experiment logs, or things obvious from reading the code.
  - **Stay under 22 KB (UTF-8)**: Context truncates ~24 KB. Put deep notes in `.agents/references/` (`site-notes.md`, `debugging.md`, `localization.md`, `release.md`) and update the task router.

## Where to look (task router)

| Task or symptom | Primary files |
|---|---|
| Viewer sizing, positioning, lock/zoom, keys, mouse, wheel, galleries, video/audio/HLS | `js/hoverzoom.js` |
| Site-specific preview broken or missing | `plugins/<site>.js`, **`plugins/*_a.js`** (all-sites embed/CDN plugins), `plugins/default.js` |
| Media blocked (403, hotlink, Referer, CORS) | `ruleset.json` (`declarativeNetRequest` header rules) |
| Cross-origin fetch, downloads, history, permissions, new tab/window, banlist | `js/background.js` |
| Option defaults, Options UI, toolbar popup | `js/common.js` (`factorySettings`), `html/options.html` + `js/options.js`, `html/popup.html` + `js/popup.js` |
| Option names & real semantics (many are negated!) | `_locales/en/messages.json` (`opt*` keys) |
| Localization, store descriptions, Crowdin sync | `_locales/*/messages.json`, `promo/description.txt`, `promo/_locales/*/description.txt`, `crowdin.yml`, `.agents/references/localization.md` |
| Domain matching, plugin registration, page-world shims | `manifest.json` |
| Packaging & publishing releases (GitHub + 3 stores) | `release.py`, `.github/workflows/ship-release.yml`, `.github/scripts/publish_stores.py`, `.github/workflows/release.yml`, `.github/scripts/package_release.py`, `.agents/references/release.md` |
| Issue templates, triage labels, changelog exclusions | `.github/ISSUE_TEMPLATE/`, `.github/workflows/needs-info.yml`, `.github_changelog_generator`, `/triage` skill |
| Live browser debugging (CDP / OMP Relay), hover reproduction | `.agents/references/debugging.md` |
| Site-specific notes (`instagram.js`, `ebay.js`, `twitter.js`, `chatgpt.js`, `gemini.js`) | `.agents/references/site-notes.md` |

## Invariants and gotchas

### Plugins and Options UI
- **Outermost `.hoverZoomLink` wins**: `documentMouseMove()` reads `.data()` on `target.parents('.hoverZoomLink').add(target)` (document order, so outermost wins). Never tag an outer wrapper generically if inner elements need distinct previews.
- **Plugin boilerplate, state, and delegated listeners**: Always register at top level with `var hoverZoomPlugins = hoverZoomPlugins || []; hoverZoomPlugins.push({ ... });` — never wrap a plugin in an IIFE with `globalThis`/`window.hoverZoomPlugins`. Store caches that must survive repeated scans directly on the plugin object (accessed via `this` inside `prepareImgLinks`). Because `prepareImgLinks()` runs repeatedly on clicks, scrolls, and DOM mutations (`prepareImgLinksAsync()`), bind delegated `document` handlers with a namespaced jQuery event (e.g., `$(document).off('mouseover.hzSite').on('mouseover.hzSite', ...)`) instead of adding an `initialized` flag or stacking listeners. Every scan covers the whole page: filter by URL in the selector (`[style*="site.com"]`, never `[style]`) and don't read `innerHTML` of the document on scan.
- **No top-level DOM/site side effects in `plugins/*.js`**: `js/options.js` (`loadPlugins()`) injects every plugin listed in `manifest.json` into `html/options.html` to build the Plugins tab. Keep all site/DOM logic inside `prepareImgLinks`.
- **Cookies vs. CORS in plugin fetches**: Use `chrome.runtime.sendMessage({action: 'ajaxGet' | 'ajaxRequest', ...})` for cross-origin requests. Use direct same-origin `fetch(url, {credentials: 'include'})` from the content script when the endpoint requires `SameSite=Lax` session cookies (background fetches have a foreign origin and omit them). Prefer direct same-origin `fetch()` over adding a `MAIN`-world fetch/XHR hook — reserve page-world hooks for APIs that genuinely cannot be replayed from the isolated content script, and always declare them in `manifest.json` `content_scripts` with `"world": "MAIN"` and `"run_at": "document_start"` (activated lazily via `injectPageHook()` in `js/tools.js` / `hzActivatePageHook` event) rather than injecting `<script>` elements.
- **Hover-resolved SPA plugins**: Clear any `resolved` `WeakSet`/cache whenever `location.href` changes, or elements reused across SPA routes leak stale media. Do not pre-tag thumbnails that require async full-res resolution with the thumbnail URL on scan, because `documentMouseMove()` checks `if (!imgFullSize)` and locks onto the thumbnail preview before the async upgrade finishes.
- **`*_a.js` vs. `<site>.js` separation**: Keep all-sites `*_a.js` plugins separate from domain-specific `<site>.js` plugins, and make `*_a.js` exit early on domains handled by `<site>.js` so it cannot tag inner `<img>` elements under a site plugin's wrapper or hover-resolved target.
- **Adding, changing, or removing an option**: Update (1) `factorySettings` in `js/common.js`, (2) control with `data-option="<key>"` in `html/options.html` (Options & Popup are plain vanilla HTML/CSS/JS with no jQuery or Gumby; changes auto-save via `scheduleSave()` in `js/options.js`, and optional `data-scale="100"`, `data-unit="ms"`, `data-type`, `data-min`/`data-max`, or `data-range-pair` attributes handle conversion and clamping), (3) any custom dependent logic in `js/options.js`, and (4) `opt*` keys and `description` metadata in `_locales/en/messages.json` (plus FAQ entries / `promo/description.txt` if user-facing behavior changed; delete obsolete keys once unreferenced).
- **Issue templates & Options sync**: Keep `js/options.js` (`#lnkReportIssue` -> `?template=bug-report.yml&version=...&browser=...`), cross-template `?template=` links in `.github/ISSUE_TEMPLATE/*.yml`, and exact label names in `.github/workflows/needs-info.yml` + `.github_changelog_generator` in sync. Keep `version` and `browser` as `input` fields (GitHub ignores URL prefill on `dropdown`).
- **Debug logging gotcha**: `init()` overwrites the top-level `debug` flag with `options.debug` (Options → Advanced → Enable debug) once storage loads. Editing `debug = true` at the top of `js/hoverzoom.js` only keeps `Logger()` active (bound at parse time), while `cLog`/`cTime*` and `new Hls({debug})` revert to `options.debug`.

### Input, wheel, click-through, and closing
- **Action key codes**: Positive integers = `event.which` key codes; negative integers = mouse buttons (`-1` right-hold, `-2` middle-hold, `-3` right short, `-4` middle short). Dispatch flows through `mouseAction()`, `options.mouseClickHoldTime`, and `preventDefaultMouseAction()` (`contextmenu`/`auxclick`).
- **Keyboard goes through `js/keyCapture.js`**: Its `window` capture listeners load at `document_start` so HZ+ gets keys before the page and other extensions (e.g. RES); `bindEvents()` sets `hzKeyListener = windowOnKey`. `documentOnKeyDown()` must return `false` exactly when the key was used (it's then hidden from everyone, including plugins); unused keys and Ctrl/Alt/Cmd shortcuts must pass through.
- **Wheel precedence (`documentOnMouseWheel`, dynamic non-passive `window` listener)**: Never attach an always-on non-passive `wheel` (or deprecated `mousewheel`) listener in `bindEvents()` — it disables compositor scrolling on every page. `syncWheelListener()` / `needsWheelListener()` attaches `wheel` (`{passive: false}`) only while `#hzViewer` is visible and one of the 3 consumers below applies; call `syncWheelListener()` on any visibility/lock/media transition (and update `needsWheelListener()` when adding a new wheel action). Calls `preventDefault()` whenever handled; exact branch order:
  1. Gallery navigation (`options.galleriesMouseWheel`, **skipped while `viewerLocked`**).
  2. Zoom (`viewerLocked`).
  3. Video seek by `options.videoPositionStep` seconds (skipped if `options.disableMouseWheelForVideo` is true).
  Note: `prevImgKey`/`nextImgKey` also rotate galleries or seek videos.
- **Click-through**: `#hzViewer`'s click handler forwards clicks to `hz.currentLink` (`pointer-events: auto` only while locked or cursor-hidden). **Exception**: clicks whose `event.target.tagName === 'VIDEO'` are NOT forwarded so native pause/play controls don't open the underlying post.
- **Closing & `currentSrcToken`**: Always increment `currentSrcToken` when scheduling/loading a new source so an in-flight fade-out doesn't wipe it. Gallery image→image swaps reuse `imgFullSize` (change `src`); media-type changes recreate it (`removeMedias()` + `loadFullSizeImage()`).
- **Never pass `closeHoverZoomViewer` bare to jQuery `.on()`**: jQuery passes `event` as the first arg (`now`), making it truthy and bypassing `!now && viewerLocked` (e.g., killing locked previews on tab switch). Always wrap: `() => closeHoverZoomViewer()`.
- **Diagnostic — hover silently does nothing** (no loader, no network request, viewer hidden): Suspect a stuck non-null `imgFullSize` (a close/cancel path hid/emptied the viewer without running `removeMedias()`/`cleanupViewerState()`), which traps `documentMouseMove()` in its `else { posViewer(); }` branch until navigation.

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

### Localization & store copy (full guide: `.agents/references/localization.md`)
- **Core guardrails**: Keep `_locales/en/messages.json` (both `message` and `description`), `promo/description.txt`, and `README.md` truthful to actual UI/behavior (delete obsolete keys). Preserve `$N` placeholders and dynamic key casing (e.g., `optRotateImageKeyTitle`), keep `extDescription` ≤ 132 chars, never list third-party website/brand names in `promo/description.txt` (*Yellow Argon* / Keyword Spam), translate CSS opacity controls as *opacity* (never *transparency*), and avoid em/en dashes (`—`, `–`).
- **Crowdin & PRs**: Read `.agents/references/localization.md` before Crowdin syncs (`-b master`, API v2 for `promo/description.txt`, per-language `/translations`) or `l10n_master` PR conflicts.

## Core architecture (`js/hoverzoom.js`)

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

### Lifecycle (5 steps)
1. **Scan**: `prepareImgLinks()` / `prepareImgLinksAsync()` runs enabled plugins, pausing every 10 ms between them (`runPlugins()`) (also triggered by `MutationObserver`, scroll, and clicks). Plugins call `imgLinksPrepared(links, name)` (adds `.hoverZoomLink`, unescapes URLs, prepares captions) or call `hoverZoom.prepareLink(link, src)` lazily on hover.
2. **Hover**: `documentMouseMove()` finds `.hoverZoomLink` in target ancestry. If `!imgFullSize`, schedules `loadFullSizeImage()` after `displayDelay` / `displayDelayVideo` (0 ms with `actionKey`). If `imgFullSize` is already set, it only calls `posViewer()`.
3. **Load**: `loadFullSizeImage()` creates one of:
   - `<video>` (plus a hidden synced `<audio>` if `srcDetails.audioUrl` is set),
   - visible `<audio controls>` over `images/spectrogram.png` `<img>` (standalone audio),
   - `<video>` attached to `hls.js` (`srcDetails.playlist`), or
   - `<img>`.
4. **Display / Fallback**: On `load` (image) or `loadedmetadata`/`loadeddata` (video/HLS) → `srcFullSizeOnLoad()` / `displayFullSizeImage()` rebuilds `#hzViewer` children and fades in. On error → `srcFullSizeOnError()` advances `hoverZoomSrcIndex` to try the next candidate URL (unless `abortOnFirstError` is set).
5. **Layout**: `posViewer()` handles all sizing and positioning; re-runs on every `mousemove` over the same link.

### Key state (inside `loadHoverZoom()` unless noted)
- `hoverZoom.currentLink` (alias `hz.currentLink`) — jQuery object of the active `.hoverZoomLink`.
- `imgFullSize` — jQuery of the active `<img>` or `<video>` (or `images/spectrogram.png` `<img>` for standalone audio); `null` means nothing is displayed.
- `srcDetails` — Current source metadata: `url`, `audioUrl`, `audioMuted`, `subtitlesUrl`, `video`/`playlist`/`audio` flags, `naturalWidth`/`naturalHeight`, `naturalSrc` (URL the natural dims belong to).
- `hls` (module scope) — Active `Hls` instance for playlist playback.
- `viewerLocked`, `zoomFactor`, `zoomFactorSrc` — Lock mode state (`zoomFactorSrc` tracks which `naturalSrc` the current `zoomFactor` belongs to).
- `loading`, `lastScrollTime`, `options` (loaded from `factorySettings`), key-state flags (`*KeyDown`), `zoomSpeedFactor`.
- `currentSrcToken` — Monotonic counter incremented whenever a new source is scheduled/loaded so an older fade-out's `cleanupViewerState()` cannot wipe the new source.

### Viewer DOM (rebuilt fresh by `displayFullSizeImage()`)
- `#hzViewer` (appended to `document.body`, `hoverZoom.hzViewer`):
  - `#hzAbove` — caption/details row above media
  - `#hzContainer` (`hz.hzViewer.hzContainer`) — flex wrapper holding media + overlays (`#hzGallery`, `#hzPlaybackProgress`, `#hzMsg`)
  - `#hzBelow` — caption/details row below media
- `#hzLoader` (sibling on `document.body`) — loading spinner; while `#hzLoader.imgLoading` exists, `posViewer()` skips media sizing.

## Repo layout

- `js/hoverzoom.js` — All core preview behavior (~5k lines, single `loadHoverZoom()` closure).
- `js/common.js` — `factorySettings` (single source of truth for option names/defaults), `loadOptions()`, `isExcludedSite()`, `i18n()`, `loadKeys()`.
- `js/background.js` — MV3 service worker (Firefox background script): `ajaxGet`, `ajaxRequest`, `ajaxGetHeaders`, `downloadFile`, `downloadFileBlob`, `getPermissionsContains`, `addUrlToHistory`, `showPageAction`, `openViewTab`, `openViewWindow`, session/ban storage.
- `js/tools.js` — Loaded before `hoverzoom.js`: `isChromiumBased`, async `chrome.storage` wrappers (`optionsStorage*`, `sessionStorage*`, `localStorage*`), and `injectPageHook()`.
- `js/keyCapture.js` — `document_start` key listener for `hoverzoom.js`.
- `js/findMatchingBracket.js` — Loaded **after** `hoverzoom.js`; provides `matchBracket()` wrapped by `hoverZoom.matchBracket()`/`matchBrackets()`.
- `plugins/` — Three tiers of plugins (each pushes onto global `hoverZoomPlugins`):
  1. `plugins/default.js` — Always loaded in core content script (direct image/video/playlist/audio links and `<video>`/`<audio>` tags).
  2. `plugins/*_a.js` — ~60 "all-sites" plugins loaded on `<all_urls>` (`all_frames: true`) for shared hosts/CDNs (e.g., `imgur_a.js`, `twitter_a.js`, `cloudflare_a.js`). **Check these when a URL is unexpectedly rewritten on another site.**
  3. `plugins/<site>.js` — Domain-matched entries in `manifest.json`. Multiple plugins can match the same domain (e.g., `reddit.com` loads `reddit.js`, `redgifs.js`, `clips.twitch.js`, etc.).
- `ruleset.json` — `declarativeNetRequest` `modifyHeaders` rules (Referer/Origin/CORS). `release.py` strips `Access-Control-Allow-Origin` and `Cross-Origin-Resource-Policy` for Firefox builds.
- `html/options.html` + `js/options.js`, `html/popup.html` + `js/popup.js` — Extension UI. Control IDs mirror option names (`chk*`, `txt*`, `sel*`, `rng*`).
- `_locales/*/messages.json`, `promo/description.txt`, `promo/_locales/*/description.txt`, `crowdin.yml` — Extension UI strings and store listings across English + 51 target locales (50 Chrome-supported + `si` for Firefox). **Always read `opt*` in `_locales/en/messages.json` before changing option logic**: several options are negated (e.g., `disableMouseWheelForVideo` = checked disables wheel seeking).
- `manifest.json` — Execution order for core `<all_urls>` content script: `jquery-4.1.0.js` → `tools.js` → `common.js` → `plugins/default.js` → `hoverzoom.js` → `hls.js` → `findMatchingBracket.js`. Also registers page-world shims declaratively as `"world": "MAIN"` content scripts at `"document_start"` (`js/hoverZoomXHROpen.js`, `js/duckduckgoInjected.js`, `js/hoverZoomVintedFetch.js`, `js/hoverZoomPageHook.js`).

## Development and verification workflow

1. **Syntax & localization checks**: Run `node --check <file>` on every modified `.js` file and validate JSON syntax when editing `manifest.json`, `ruleset.json`, or `_locales/*/messages.json`.
2. **Reload extension**: The extension is loaded unpacked from this repo. Ask the user to reload it in `chrome://extensions`, then **ask before reloading/re-navigating** the target tab (content scripts only re-inject on navigation).
3. **Live debugging & hover reproduction**: See `.agents/references/debugging.md` for OMP Browser Relay / Chrome Remote Debugging (`127.0.0.1:9222`), isolated-world DOM probing, auth-gated UI testing, and the uninterrupted hover reproduction checklist.
