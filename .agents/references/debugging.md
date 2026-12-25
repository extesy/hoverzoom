# Live Debugging & Verification Recipes

## Live debugging strategy (OMP Browser Relay or Chrome Remote Debugging)

- **Triage before probing**: Read the site plugin, its paired `*_a.js` plugin, `manifest.json` domain matches, and open GitHub issues (`gh issue list/view`, needs `BypassSandbox: true` on Windows) before touching live pages.
- **Skip bare `curl`/HTTP probes on WAF-protected sites** (Akamai/Cloudflare, e.g. eBay) — TLS/bot checks reject CLI clients. Inspect directly in Chrome via OMP Browser Relay (when available) or Chrome Remote Debugging instead.
- **Chrome Remote Debugging (`127.0.0.1:9222`)**: When OMP Browser Relay isn't available, connect directly via CDP. Modern Chrome built-in remote debugging disables HTTP `/json/list` & `/json/version` (404); read the WebSocket endpoint from `%LOCALAPPDATA%\Google\Chrome\User Data\DevToolsActivePort` (line 1 = port, line 2 = `/devtools/browser/<guid>`) and connect via a PEP 723 `uv run` scratch script (`websockets`, `BypassSandbox: true` because the Windows sandbox blocks `127.0.0.1`).
- **Tab safety & transient redirects**: Never navigate or reload existing user tabs without asking; open a dedicated test tab (e.g. CDP `Target.createTarget`) when none is open. Wait ~8–10 s before assuming a site is stuck on a real CAPTCHA — JS interstitials (e.g. eBay `splashui/challenge`) often auto-redirect in 1–2 s.
- **Single-pass diagnostic**: Capture all signals in one run: (a) `.hoverZoomLink` counts grouped by `tagName + className`, (b) full ancestor chain + multi-point `document.elementFromPoint` grid across thumbnails, (c) a `MutationObserver` on the card container during hover (`page.mouse.move` / CDP `Input.dispatchMouseEvent` `mouseMoved`) to catch `mouseenter`-triggered DOM swaps/overlays that fire *before* `mousemove`, (d) unfiltered network events during hover to catch broken/403/418 endpoints, and (e) `#hzViewer`/`#hzGallery`/`#hzLoader` DOM state.
- **Isolated world — probe via DOM**: Content scripts run in an isolated world; page `evaluate` cannot read `hoverZoom`, `imgFullSize`, or plugin closures. Inspect `#hzViewer` (`getBoundingClientRect()`, `style`), `#hzViewer img`, `#hzViewer video` (`videoWidth`, `videoHeight`, `currentTime`, `style.width`), `#hzContainer`, `#hzGallery`, and `#hzLoader` instead (stash element refs in a main-world global to detect when `displayFullSizeImage()` rebuilds `#hzContainer`/`<video>`).
- **Auth-gated UIs** (e.g. Seller Hub): Inject the reported HTML snippet into a same-origin tab, let `MutationObserver` trigger `prepareImgLinksAsync()`, hover the overlay, verify `#hzViewer`, then remove the test node.

## Hover reproduction checklist

> run in **one uninterrupted browser call** — any real mouse movement by the user closes the preview

1. Query `.hoverZoomLink` elements and pick one with a non-zero `getBoundingClientRect()`.
2. `page.mouse.move()` to its center.
3. Wait `displayDelay` (100 ms) or `displayDelayVideo` (500 ms) + media load (poll for `#hzViewer img` `complete` or `#hzViewer video` `videoWidth > 0`).
4. Keep the pointer inside that element's rect for follow-up moves or `page.mouse.wheel({deltaY})` (moving off the link or left-clicking page background closes/cancels the preview).
