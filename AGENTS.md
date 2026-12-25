# AGENTS.md

Operational guide for fixing bugs and updating plugins in **Hover Zoom+** (Chrome, Firefox, and Edge MV3 browser extension, min Chrome/Edge 156, Firefox 153.0).

## Hard rules (read first)

- **Plain classic-script JS only**: NO build step, NO npm/node_modules, NO test suite, NO linter, and **NO ES modules (`import`/`export`)** — content scripts share globals in classic script scope.
- **Cross-browser MV3 (Chrome / Firefox / Edge)**: Do not rely unconditionally on Chrome-only APIs (check `isChromiumBased` in `js/tools.js`), and **keep both `background.service_worker` and `background.scripts`** in `manifest.json` (`release.py` strips per browser).
- **Never hand-edit**: `CHANGELOG.md` (auto-generated) or vendored files (`js/hls.js`, `js/jszip.js`, `js/jquery-4.1.0.js`).
- **Follow existing patterns; never add core workarounds for plugins**: Before inventing a new mechanism or adding APIs/hooks to `js/hoverzoom.js` for a single plugin, check how existing plugins (e.g., `plugins/twitter.js`, `plugins/instagram.js`) solve the same problem and match that pattern. For async galleries/media, wait for resolution on hover before calling `hoverZoom.displayPicFromElement()` (with thumbnail fallback on failure) instead of pre-tagging thumbnails and adding core plumbing to mutate an already-open viewer.
- **Always syntax-check** every edited `.js` file with `node --check <path>`.
- **Browser etiquette**: Never navigate or reload the user's browser tabs without asking first (reloading can trigger autoplay media or lose state).
- **Keep this file a living document**: Update `AGENTS.md` in the same change as code that alters architecture or reveals a durable gotcha:
  - **Update immediately** when files, symbols, DOM IDs, options, or workflows change — correct or delete stale facts instead of appending contradictions.
  - **Only add** non-obvious, reusable facts/invariants/recipes (use stable symbol names, never line numbers). Put site-specific discoveries under `## Site-specific notes`.
  - **Never add** task-specific narratives, dead-end experiment logs, or things obvious from reading the code.

## Where to look (task router)

| Task or symptom | Primary files |
|---|---|
| Viewer sizing, positioning, lock/zoom, keys, mouse, wheel, galleries, video/audio/HLS | `js/hoverzoom.js` |
| Site-specific preview broken or missing | `plugins/<site>.js`, **`plugins/*_a.js`** (all-sites embed/CDN plugins), `plugins/default.js` |
| Media blocked (403, hotlink, Referer, CORS) | `ruleset.json` (`declarativeNetRequest` header rules) |
| Cross-origin fetch, downloads, history, permissions, new tab/window, banlist | `js/background.js` |
| Option defaults, Options UI, toolbar popup | `js/common.js` (`factorySettings`), `html/options.html` + `js/options.js`, `html/popup.html` + `js/popup.js` |
| Option names & real semantics (many are negated!) | `_locales/en/messages.json` (`opt*` keys) |
| Localization, store descriptions, Crowdin sync | `_locales/*/messages.json`, `promo/description.txt`, `promo/_locales/*/description.txt`, `crowdin.yml` |
| Domain matching, plugin registration, page-world shims | `manifest.json` |
| Packaging Chrome / Firefox / Edge release zips & `.crx`/`.xpi` | `release.py` (`release.cmd`), `.github/workflows/release.yml`, `.github/scripts/package_release.py` |

## Invariants and gotchas

### Plugins and Options UI
- **Outermost `.hoverZoomLink` wins**: `documentMouseMove()` builds `target.parents('.hoverZoomLink').add(target)`. jQuery `.add()` returns document order, so `.data()` reads the **outermost** ancestor. Never tag an outer wrapper with a generic source if inner elements need distinct previews.
- **Plugin boilerplate, state, and delegated listeners**: Always register at top level with `var hoverZoomPlugins = hoverZoomPlugins || []; hoverZoomPlugins.push({ ... });` — never wrap a plugin in an IIFE with `globalThis`/`window.hoverZoomPlugins`. Store caches that must survive repeated scans directly on the plugin object (accessed via `this` inside `prepareImgLinks`). Because `prepareImgLinks()` runs repeatedly on clicks, scrolls, and DOM mutations (`prepareImgLinksAsync()`), bind delegated `document` handlers with a namespaced jQuery event (e.g., `$(document).off('mouseover.hzSite').on('mouseover.hzSite', ...)`) instead of adding an `initialized` flag or stacking listeners.
- **No top-level DOM/site side effects in `plugins/*.js`**: `js/options.js` (`loadPlugins()`) injects every plugin listed in `manifest.json` into `html/options.html` to build the Plugins tab. Keep all site/DOM logic inside `prepareImgLinks`.
- **Cookies vs. CORS in plugin fetches**: Use `chrome.runtime.sendMessage({action: 'ajaxGet' | 'ajaxRequest', ...})` for cross-origin requests. Use direct same-origin `fetch(url, {credentials: 'include'})` from the content script when the endpoint requires `SameSite=Lax` session cookies (background fetches have a foreign origin and omit them). Prefer direct same-origin `fetch()` over adding a `MAIN`-world fetch/XHR hook — reserve page-world hooks for APIs that genuinely cannot be replayed from the isolated content script, and always declare them in `manifest.json` `content_scripts` with `"world": "MAIN"` and `"run_at": "document_start"` (activated lazily via `injectPageHook()` in `js/tools.js` / `hzActivatePageHook` event) rather than injecting `<script>` elements.
- **Hover-resolved SPA plugins**: Clear any `resolved` `WeakSet`/cache whenever `location.href` changes, or elements reused across SPA routes leak stale media. Do not pre-tag thumbnails that require async full-res resolution with the thumbnail URL on scan, because `documentMouseMove()` checks `if (!imgFullSize)` and locks onto the thumbnail preview before the async upgrade finishes.
- **`*_a.js` vs. `<site>.js` separation**: Keep all-sites `*_a.js` plugins separate from domain-specific `<site>.js` plugins, and make `*_a.js` exit early on domains handled by `<site>.js` so it cannot tag inner `<img>` elements under a site plugin's wrapper or hover-resolved target.
- **Adding, changing, or removing an option**: Update (1) `factorySettings` in `js/common.js`, (2) control with `data-option="<key>"` in `html/options.html` (Options & Popup are plain vanilla HTML/CSS/JS with no jQuery or Gumby; changes auto-save via `scheduleSave()` in `js/options.js`, and optional `data-scale="100"`, `data-unit="ms"`, `data-type`, `data-min`/`data-max`, or `data-range-pair` attributes handle conversion and clamping), (3) any custom dependent logic in `js/options.js`, and (4) `opt*` keys and `description` metadata in `_locales/en/messages.json` (plus FAQ entries / `promo/description.txt` if user-facing behavior changed; delete obsolete keys once unreferenced).
- **Debug logging gotcha**: `init()` overwrites the top-level `debug` flag with `options.debug` (Options → Advanced → Enable debug) once storage loads. Editing `debug = true` at the top of `js/hoverzoom.js` only keeps `Logger()` active (bound at parse time), while `cLog`/`cTime*` and `new Hls({debug})` revert to `options.debug`.

### Input, wheel, click-through, and closing
- **Action key codes**: Positive integers = `event.which` key codes; negative integers = mouse buttons (`-1` right-hold, `-2` middle-hold, `-3` right short, `-4` middle short). Dispatch flows through `mouseAction()`, `options.mouseClickHoldTime`, and `preventDefaultMouseAction()` (`contextmenu`/`auxclick`).
- **Wheel precedence (`documentOnMouseWheel`, dynamic non-passive `window` listener)**: Never attach an always-on non-passive `wheel` (or deprecated `mousewheel`) listener in `bindEvents()` — it disables compositor scrolling on every page. `syncWheelListener()` / `needsWheelListener()` attaches `wheel` (`{passive: false}`) only while `#hzViewer` is visible and one of the 3 consumers below applies; call `syncWheelListener()` on any visibility/lock/media transition (and update `needsWheelListener()` when adding a new wheel action). Calls `preventDefault()` whenever handled; exact branch order:
  1. Gallery navigation (`options.galleriesMouseWheel`, **skipped while `viewerLocked`**).
  2. Zoom (`viewerLocked`).
  3. Video seek by `options.videoPositionStep` seconds (skipped if `options.disableMouseWheelForVideo` is true).
  Note: `prevImgKey`/`nextImgKey` also rotate galleries (`rotateGalleryImg`) or seek videos (`changeVideoPosition`).
- **Click-through**: `#hzViewer`'s click handler forwards clicks to `hz.currentLink` (viewer only sets `pointer-events: auto` while locked or cursor-hidden). **Exception**: clicks whose `event.target.tagName === 'VIDEO'` are NOT forwarded so native pause/play controls don't open the underlying post.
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

### Localization & Crowdin
- **Keep copy truthful to actual behavior**: Whenever options, popup controls, shortcuts, FAQ steps, or permissions change, update `_locales/en/messages.json` (both `message` and `description`), `promo/description.txt`, and `README.md` in the same change. Delete unused keys when removing UI/options (verify zero references across `html/`, `js/`, and `manifest.json`), and verify UI paths match the real DOM (e.g., whitelist mode lives in Options → Sites, not the toolbar popup).
- **Key naming, placeholders, and store limits**: Match exact casing for dynamically constructed keys (e.g., `opt<ActionKey>Title`/`Description` in `js/options.js` and `js/popup.js`, such as `optRotateImageKeyTitle`). Preserve Chrome i18n placeholders (`$1`, `$2`, …), keep `extDescription` strictly ≤ 132 characters in every locale (Chrome Web Store hard limit), never list third-party website/brand names in `promo/description.txt` (triggers Chrome Web Store *Yellow Argon* / Keyword Spam rejections), leave brand names (`Hover Zoom+` / `HoverZoom`) untranslated, and avoid LLM prose markers (em-dashes `—`, en-dashes `–`) in UI and store copy.
- **Translator context (`description`) & semantic direction**: Every key's English `description` in `_locales/en/messages.json` is shown to Crowdin translators and exported into all 51 locale files. State exact UI context, matching-label / antonym constraints, and polarity—especially for negated options (`disable*`) and CSS opacity controls (`optPicturesOpacity`, `optCaptionOpacity`, `optDetailsOpacity`, `optAmbilightBackgroundOpacity`, where `100%` = opaque and `0%` = invisible: must translate as *opacity*, never *transparency*). Avoid over-strict grammar rules (such as forcing lowercase on German nouns) that conflict with target languages.
- **Vertical & horizontal consistency**: Keep terminology consistent *vertically* within each locale (identical `opt*UnitName` units, FAQ UI paths matching translated `optPage*`/`optWhitelistMode`/option labels, one opacity term across all four opacity keys) and *horizontally* across all 51 target locales (do not add or remove languages unless asked).
- **Crowdin sync (`crowdin.yml`, project `143326`, branch `master`)**:
  - Always pass `-b master` (`preserve_hierarchy: true` in `crowdin.yml` prevents duplicate root files). On Windows, run `crowdin` CLI and Crowdin REST API scripts with `BypassSandbox: true` (reads `~/.crowdin.yml`).
  - **Avoid `crowdin upload translations` for `promo/description.txt`**: Crowdin splits `promo/description.txt` into 12 sentence segments (`fileId=4`), and CLI `.txt` uploads fail on CJK/Thai/RTL sentence boundaries, producing duplicated or mixed-English output. Upload promo translations per segment via Crowdin REST API v2, querying `GET /projects/143326/strings?fileId=4` dynamically (source edits can change string IDs; never hardcode them).
  - **Approvals & cleanup**: Query per-language translations via `GET /projects/143326/languages/{code}/translations?fileId={fid}` (the project-wide `/translations` endpoint omits `stringId`). Approve every validated translation and delete superseded/unapproved suggestions so zero unapproved leftovers remain, then verify `crowdin status -b master` reports `100, 100` across all 51 locales (allow a few seconds for Crowdin's progress cache to refresh).
  - **Resolving `l10n_master` PR conflicts**: Crowdin exports updated English `description` fields into all 51 `_locales/*/messages.json` files. Before resolving conflicts with `master`, semantically diff `message` values, keys, and `promo/_locales/*/description.txt` across all 51 locales so stale translations never overwrite newer ones, while keeping Crowdin's propagated `description` metadata in sync.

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
1. **Scan**: `prepareImgLinks()` / `prepareImgLinksAsync()` runs enabled plugins (also triggered by `MutationObserver`, scroll, and clicks). Plugins call `imgLinksPrepared(links, name)` (adds `.hoverZoomLink`, skips links whose `hoverZoomSrc[0]` equals the thumbnail `src`, unescapes URLs, prepares captions) or call `hoverZoom.prepareLink(link, src)` lazily on hover.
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
- `loading`, `lastScrollTime`, `options` (loaded from `factorySettings`), key-state flags (`actionKeyDown`, `fullZoomKeyDown`, `hideKeyDown`, `plusKeyDown`, `minusKeyDown`, `arrowUpKeyDown`, `arrowDownKeyDown`, `zoomSpeedFactor`).
- `currentSrcToken` — Monotonic counter incremented whenever a new source is scheduled/loaded so an older fade-out's `cleanupViewerState()` cannot wipe the new source.

### Viewer DOM (rebuilt fresh by `displayFullSizeImage()`)
- `#hzViewer` (appended to `document.body`, `hoverZoom.hzViewer`):
  - `#hzAbove` — caption/details row above media
  - `#hzContainer` (`hz.hzViewer.hzContainer`) — flex wrapper holding media + overlays (`#hzGallery`, `#hzPlaybackProgress`, `#hzMsg`)
  - `#hzBelow` — caption/details row below media
- `#hzLoader` (sibling on `document.body`) — loading spinner; while `#hzLoader.imgLoading` exists, `posViewer()` skips media sizing.

## Repo layout

- `js/hoverzoom.js` — All core preview behavior (~5k lines, single `loadHoverZoom()` closure). Most core bugs live here.
- `js/common.js` — `factorySettings` (single source of truth for option names/defaults), `loadOptions()`, `isExcludedSite()`, `i18n()`, `loadKeys()`.
- `js/background.js` — MV3 service worker (Firefox background script): `ajaxGet`, `ajaxRequest`, `ajaxGetHeaders`, `downloadFile`, `downloadFileBlob`, `getPermissionsContains`, `addUrlToHistory`, `showPageAction`, `openViewTab`, `openViewWindow`, session/ban storage.
- `js/tools.js` — Loaded before `hoverzoom.js`: `isChromiumBased`, async `chrome.storage` wrappers (`optionsStorage*`, `sessionStorage*`, `localStorage*`), and `injectPageHook()`.
- `js/findMatchingBracket.js` — Loaded **after** `hoverzoom.js`; provides `matchBracket()` wrapped by `hoverZoom.matchBracket()`/`matchBrackets()`.
- `plugins/` — Three tiers of plugins (each pushes onto global `hoverZoomPlugins`):
  1. `plugins/default.js` — Always loaded in core content script (direct image/video/playlist/audio links and `<video>`/`<audio>` tags).
  2. `plugins/*_a.js` — ~60 "all-sites" plugins loaded on `<all_urls>` (`all_frames: true`) for shared hosts/CDNs (e.g., `imgur_a.js`, `twitter_a.js`, `cloudflare_a.js`). **Check these when a URL is unexpectedly rewritten on another site.**
  3. `plugins/<site>.js` — Domain-matched entries in `manifest.json`. Multiple plugins can match the same domain (e.g., `reddit.com` loads `reddit.js`, `redgifs.js`, `clips.twitch.js`, etc.).
- `ruleset.json` — `declarativeNetRequest` `modifyHeaders` rules (Referer/Origin/CORS). `release.py` strips `Access-Control-Allow-Origin` and `Cross-Origin-Resource-Policy` for Firefox builds.
- `html/options.html` + `js/options.js`, `html/popup.html` + `js/popup.js` — Extension UI. Control IDs mirror option names (`chk*`, `txt*`, `sel*`, `rng*`).
- `_locales/*/messages.json`, `promo/description.txt`, `promo/_locales/*/description.txt`, `crowdin.yml` — Extension UI strings and store listings across English + 51 target locales (50 Chrome-supported + `si` for Firefox). **Always read `opt*` in `_locales/en/messages.json` before changing option logic**: several options are negated (e.g., `disableMouseWheelForVideo` = checked disables wheel seeking).
- `manifest.json` — Execution order for core `<all_urls>` content script: `jquery-4.1.0.js` → `tools.js` → `common.js` → `plugins/default.js` → `hoverzoom.js` → `hls.js` → `findMatchingBracket.js`. Also registers page-world shims declaratively as `"world": "MAIN"` content scripts at `"document_start"` (`js/hoverZoomXHROpen.js`, `js/duckduckgoInjected.js`, `js/hoverZoomVintedFetch.js`, `js/hoverZoomPageHook.js`).
- **Vendored (do not edit)**: `js/hls.js` (HLS/DASH playback), `js/jszip.js` (pixiv), `js/jquery-4.1.0.js`.

## Development and verification workflow

1. **Syntax & localization checks**: Run `node --check <file>` on every modified `.js` file and validate JSON syntax when editing `manifest.json`, `ruleset.json`, or `_locales/*/messages.json`. When modifying UI strings or localization files, also verify zero missing/orphan i18n keys, `extDescription` ≤ 132 chars, intact `$N` placeholders, no `—`/`–` dashes, and 100% translated/approved status on Crowdin (`crowdin status -b master`).
2. **Reload extension**: The extension is loaded unpacked from this repo. Ask the user to reload it in `chrome://extensions`, then **ask before reloading/re-navigating** the target tab (content scripts only re-inject on navigation).
3. **Live debugging strategy (OMP Browser Relay or Chrome Remote Debugging)**:
   - **Triage before probing**: Read the site plugin, its paired `*_a.js` plugin, `manifest.json` domain matches, and open GitHub issues (`gh issue list/view`, needs `BypassSandbox: true` on Windows) before touching live pages.
   - **Skip bare `curl`/HTTP probes on WAF-protected sites** (Akamai/Cloudflare, e.g. eBay) — TLS/bot checks reject CLI clients. Inspect directly in Chrome via OMP Browser Relay (when available) or Chrome Remote Debugging instead.
   - **Chrome Remote Debugging (`127.0.0.1:9222`)**: When OMP Browser Relay isn't available, connect directly via CDP. Modern Chrome built-in remote debugging disables HTTP `/json/list` & `/json/version` (404); read the WebSocket endpoint from `%LOCALAPPDATA%\Google\Chrome\User Data\DevToolsActivePort` (line 1 = port, line 2 = `/devtools/browser/<guid>`) and connect via a PEP 723 `uv run` scratch script (`websockets`, `BypassSandbox: true` because the Windows sandbox blocks `127.0.0.1`).
   - **Tab safety & transient redirects**: Never navigate or reload existing user tabs without asking; open a dedicated test tab (e.g. CDP `Target.createTarget`) when none is open. Wait ~8–10 s before assuming a site is stuck on a real CAPTCHA — JS interstitials (e.g. eBay `splashui/challenge`) often auto-redirect in 1–2 s.
   - **Single-pass diagnostic**: Capture all signals in one run: (a) `.hoverZoomLink` counts grouped by `tagName + className`, (b) full ancestor chain + multi-point `document.elementFromPoint` grid across thumbnails, (c) a `MutationObserver` on the card container during hover (`page.mouse.move` / CDP `Input.dispatchMouseEvent` `mouseMoved`) to catch `mouseenter`-triggered DOM swaps/overlays that fire *before* `mousemove`, (d) unfiltered network events during hover to catch broken/403/418 endpoints, and (e) `#hzViewer`/`#hzGallery`/`#hzLoader` DOM state.
   - **Isolated world — probe via DOM**: Content scripts run in an isolated world; page `evaluate` cannot read `hoverZoom`, `imgFullSize`, or plugin closures. Inspect `#hzViewer` (`getBoundingClientRect()`, `style`), `#hzViewer img`, `#hzViewer video` (`videoWidth`, `videoHeight`, `currentTime`, `style.width`), `#hzContainer`, `#hzGallery`, and `#hzLoader` instead (stash element refs in a main-world global to detect when `displayFullSizeImage()` rebuilds `#hzContainer`/`<video>`).
   - **Auth-gated UIs** (e.g. Seller Hub): Inject the reported HTML snippet into a same-origin tab, let `MutationObserver` trigger `prepareImgLinksAsync()`, hover the overlay, verify `#hzViewer`, then remove the test node.
4. **Hover reproduction checklist** (run in **one uninterrupted browser call** — any real mouse movement by the user closes the preview):
   1. Query `.hoverZoomLink` elements and pick one with a non-zero `getBoundingClientRect()`.
   2. `page.mouse.move()` to its center.
   3. Wait `displayDelay` (100 ms) or `displayDelayVideo` (500 ms) + media load (poll for `#hzViewer img` `complete` or `#hzViewer video` `videoWidth > 0`).
   4. Keep the pointer inside that element's rect for follow-up moves or `page.mouse.wheel({deltaY})` (moving off the link or left-clicking page background closes/cancels the preview).

## Site-specific notes

> Skip this section unless working on the named plugin.

### Instagram (`plugins/instagram.js`)
- **`/api/v1/` REST endpoints are retired**: Every call returns a 404 HTML `not-logged-in` wall (including `feed/reels_tray` and `media/<id>/info`). Before blaming DOM selectors when hover does nothing, replay the exact request from page `evaluate` on `instagram.com` to inspect status/shape.
- **Posts (photos, carousels, reels)**: Served inside the HTML of `/p/<shortcode>/` (requires an HTML `accept: text/html…` header). Its `<script>` JSON blocks embed `xdt_api__v1__media__shortcode__web_info.items[0]` with REST-shaped `carousel_media`, `video_versions`, and `image_versions2` for photos, carousels, and reels alike (`/reel/<shortcode>/` does not embed it).
- **Stories & highlights**: Served inside the HTML of `/stories/highlights/<id>/` and `/stories/<username>/` (requires an HTML `accept: text/html…` header; live DOM strips those `<script>` tags after Comet boots). Pre-filter `<script>` blocks on `xdt_api__v1__feed__reels_media` before `JSON.parse`, and match the target reel by `node.id` / `node.user` (connections include adjacent preloaded reels). `/stories/<username>/` accepts usernames directly, so story tray circles extract the username from the circle DOM and fetch `/stories/<username>/` directly.
- **Feed carousels**: Slides are `ul > li` (Instagram renders only the slides around the current one, plus an empty 1px sentinel `li`, positioning each slide via `transform: translateX(k * width)`), and the `button._afxw` Next / `button._afxv` Go back arrows are siblings of that `ul`. `showPostMedia()` must never let `frame` grow past one slide (stop climbing at `el.tagName === 'UL' || el.querySelector('header, section, ul')`), or a hover that starts on an arrow tags the whole container and the arrows zoom. Key `resolved` per frame (slide), not per `<article>`, so later slides still resolve; `postMedia()` is cached, so this costs no extra fetch. Read the slide's 0-based album index from its `<li>`'s `translateX / width` (`DOMMatrix(getComputedStyle(slide).transform).m41`) and set `hoverZoomGalleryIndex` directly, since `hoverZoom.prepareLink()` always resets it to 0.
- **Opened posts & comments**: Inside `[role="dialog"]`, Instagram wraps comment `<li class="_a9zj">` elements in `<div role="button">`, and standalone `/reel/` overlays also use `<div role="button">`. `onHover()` must exit early inside `[role="dialog"]`, skip avatar/story circles on post/reel pages, and require compact single-avatar circles (`<= 120×140`, no nested `<li>`).
- **GraphQL replay** (for data not embedded in HTML): Extract `fb_dtsg` (`["DTSGInitialData",[],{"token":…}`) and `lsd` (`["LSD",[],{"token":…}`) from page HTML, then `POST /api/graphql` (`fb_dtsg`, `lsd`, `doc_id`, `variables`, `__a=1&__d=www`, `__user=0`, `x-ig-app-id`). Relay queries require their pinned `__relay_internal__pv__*` flags — capture them via `page.on('request')`. `PolarisProfilePageContentQuery` requires numeric `pk` (not username) and returns 1080px `hd_profile_pic_url_info.url`; profiles are reachable at `/<pk>/` and expose `"profile_id":"<pk>"`.
- **URLs, shortcodes & throttling**: CDN URLs are `oh`-signed (size params `stp`/`ig_cache_key` cannot be rewritten). Media ID = first 11 chars of any shortcode decoded in base-64 (`mediaId()`). Private accounts use 29–39 char codes and client-rendered shells without `og:` meta. Burst probing triggers 404 walls indistinguishable from missing IDs — pace requests and include a known-good control ID.
- **Live test profiles**: `paperboyo`, `liminalsp3ces`, `github`.
- **Known unfixed issue**: "Followed by" facepile chips share one `<a href="/…/followers/…">` ancestor (outermost `.hoverZoomLink` wins), so all 3 avatars zoom the same 150×150 image. Fix requires tagging the 32px `role="button"`/`role="link"` wrappers instead and resolving full-size avatars via `hd_profile_pic_url_info`.

### eBay (`plugins/ebay.js`, `plugins/ebay_a.js`)
- **Plugin split**: `plugins/ebay_a.js` handles `ebayimg` on third-party sites and exits early on all eBay domains matched by `plugins/ebay.js` in `manifest.json` (including `ebay.ca` and `ebay.com.tw`).
- **`/pi/layer/<itemId>` is dead and triggers Akamai IP bans (#1355)**: Never eagerly fetch `/pi/layer/` on scan (returns 403/418 and triggers Akamai edge 403 blocks). Resolve galleries lazily on hover via same-origin `fetch(location.origin + '/itm/' + itemId, { credentials: 'include' })` (100 ms hover dwell, in-memory cache, 60 s circuit breaker on 403/429/503 or challenge HTML), parsing `.ux-image-carousel-container:not(.x-photos-max-view--hide)` `.ux-image-carousel-item img` (`data-zoom-src` / `data-src` / `src`), deduplicated by `/images/g/<hash>/`. Require 9–14 digit `/itm/` IDs to skip placeholder `/itm/123456` template cards.
- **Search `s-card` hover mutation race**: On `li.s-card` search results, eBay's `mouseenter` handler on `div.su-dynamic-media-overlay` synchronously injects carousel slides and a transparent overlay `<div>` *before* `mousemove` fires. Tagging inner `<img>` elements causes first-hover cancellation until `MutationObserver` re-scans. Tag the stable outer `div.s-card__media-wrapper` (and legacy `div.s-item__image-wrapper`) instead and guard re-scans with `data-hz-ebay-ready="1"` so injected carousel `<img>`s never get tagged.
- **Seller Hub orders (#1855)**: Thumbnails sit inside `<button class="orders-image-control__ctrl">` with a sibling `<span class="orders-image-control__icon"><svg>` overlay that intercepts mouse events. Tag the `<button>` wrapper, not the `<img>`.
- **URL normalization**: Strip `/thumbs/images/` → `/images/`, upgrade `/s-l\d+\./` → `/s-l1600.` (keeping original URL as fallback) and `$_N` → `$_32`.

### Twitter / X (`plugins/twitter.js`, `plugins/twitter_a.js`)
- **React wipes `a.className` on hover**: Hovering `a[href*="/status/"]` on `x.com` triggers React to replace the entire `class` attribute (toggling `r-1peqgm7`), deleting `hoverZoomLink`. `plugins/twitter.js` restores `hoverZoomLink` in a capture-phase `mousemove` listener on `document` before core's bubble-phase `documentMouseMove`.
- **Media-grid `<img>` inside `<a>`**: On `f=media` / `/<user>/media`, `<img>` is a descendant of `<a href*="/status/">` and is the direct mouse hit target. Never let `urlReplace` tag status-tile `<img>`s or `*_video_thumb/` URLs with `.hoverZoomLink`, or hover will immediately load the static thumbnail and block async video/album resolution.
- **GIFs and albums**: GIFs link to `/photo/1` with `tweet_video_thumb/` `<img>`s; album tiles render a single `/photo/1` (or `/video/1`) `<a>` with a corner `<svg>` stacked-cards icon. Both must resolve via `hoverZoomTweetMedia` (`cdn.syndication.twimg.com/tweet-result`) rather than being treated as complete single photos from the DOM.

### ChatGPT (`plugins/chatgpt.js`)
- `/images/` cards often render signed Estuary `#thumbnail` URLs (`/backend-api/estuary/content?id=file_...%23thumbnail&sig=...`); `sig` covers `id`, so `%23thumbnail` cannot be stripped and must not pass through `deepUnescape()`. Full-resolution signed URLs come from same-origin `GET /backend-api/my/recent/image_gen?limit=50` authenticated with the Bearer token (and optional `Chatgpt-Account-Id`) from `GET /api/auth/session` (`credentials: 'include'`). Chat images already render full-res Estuary, `oaiusercontent.com`, or `blob:` URLs downscaled by CSS.

### Gemini (`plugins/gemini.js`)
- `plugins/google_a.js` handles pathname-scoped `=s0` rewriting (preserving `?authuser=...`) and bare `/gg/`/`/rd-` paths, while `plugins/gemini.js` handles Gemini-specific `blob:https://gemini.google.com/` URLs, already-`=s0` downscaled thumbnails, card overlays (`[data-test-id="image-card"]`, `button.image-button`), and skipping `.generated-image-controls` and lightbox dialogs.
