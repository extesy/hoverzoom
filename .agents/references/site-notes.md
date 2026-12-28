# Site-Specific Plugin Notes

Keep the sections sorted alphabetically by site name.

## CarGurus (`plugins/cargurus.js`)
- `/Cars/detailListingJson.action?inventoryListing=<id>` returns all photos of a listing (`listing.pictures[].url`, 1024x768 is the largest size). It must be requested from the page: requests from outside get 403/406.
- The site (DataDome) shows a CAPTCHA to automated browsers on `/details/` pages and after many requests, so the plugin waits briefly before asking. Test with saved pages, not by loading the site repeatedly.
- Search result cards are covered by a link stretched with a pseudo-element. Its own box is nearly empty, so tagging it as `.hoverZoomLink` makes the core close the viewer on the next mouse move (linkRect). Tag the parent of the link and the photo instead.

## ChatGPT (`plugins/chatgpt.js`)
- `/images/` cards often render signed Estuary `#thumbnail` URLs (`/backend-api/estuary/content?id=file_...%23thumbnail&sig=...`); `sig` covers `id`, so `%23thumbnail` cannot be stripped and must not pass through `deepUnescape()`. Full-resolution signed URLs come from same-origin `GET /backend-api/my/recent/image_gen?limit=50` authenticated with the Bearer token (and optional `Chatgpt-Account-Id`) from `GET /api/auth/session` (`credentials: 'include'`). Chat images already render full-res Estuary, `oaiusercontent.com`, or `blob:` URLs downscaled by CSS.

## Douyin (`plugins/douyin.js`)
- The API needs signed requests, and `/video/<id>` no longer has the video data. `/jingxuan?modal_id=<id>` does (`#RENDER_DATA` > `app.videoDetail`), but only when requested from the page with its cookies. Of `bitRateList`, only the `mp4` entries have sound.
- The login dialog covers the cards when logged out; remove it from the DOM before testing. Cards keep moving for about 10 s after the page loads.

## eBay (`plugins/ebay.js`, `plugins/ebay_a.js`)
- **Plugin split**: `plugins/ebay_a.js` handles `ebayimg` on third-party sites and exits early on all eBay domains matched by `plugins/ebay.js` in `manifest.json` (including `ebay.ca` and `ebay.com.tw`).
- **`/pi/layer/<itemId>` is dead and triggers Akamai IP bans (#1355)**: Never eagerly fetch `/pi/layer/` on scan (returns 403/418 and triggers Akamai edge 403 blocks). Resolve galleries lazily on hover via same-origin `fetch(location.origin + '/itm/' + itemId, { credentials: 'include' })` (100 ms hover dwell, in-memory cache, 60 s circuit breaker on 403/429/503 or challenge HTML), parsing `.ux-image-carousel-container:not(.x-photos-max-view--hide)` `.ux-image-carousel-item img` (`data-zoom-src` / `data-src` / `src`), deduplicated by `/images/g/<hash>/`. Require 9–14 digit `/itm/` IDs to skip placeholder `/itm/123456` template cards.
- **Search `s-card` hover mutation race**: On `li.s-card` search results, eBay's `mouseenter` handler on `div.su-dynamic-media-overlay` synchronously injects carousel slides and a transparent overlay `<div>` *before* `mousemove` fires. Tagging inner `<img>` elements causes first-hover cancellation until `MutationObserver` re-scans. Tag the stable outer `div.s-card__media-wrapper` (and legacy `div.s-item__image-wrapper`) instead and guard re-scans with `data-hz-ebay-ready="1"` so injected carousel `<img>`s never get tagged.
- **Seller Hub orders (#1855)**: Thumbnails sit inside `<button class="orders-image-control__ctrl">` with a sibling `<span class="orders-image-control__icon"><svg>` overlay that intercepts mouse events. Tag the `<button>` wrapper, not the `<img>`.
- **URL normalization**: Strip `/thumbs/images/` → `/images/`, upgrade `/s-l\d+\./` → `/s-l1600.` (keeping original URL as fallback) and `$_N` → `$_32`.

## Facebook (`plugins/facebook.js`)
- **Testing without an account**: Public pages (e.g. `/NASA/photos_albums`) work logged out, including `/api/graphql`: `query()` then picks up the `LSD` token, which is accepted as `fb_dtsg`. Remove the login dialog from the DOM before hovering.
- **Albums (`/media/set/?set=a.<id>`)**: `ProfileCometLegacyAlbumGridViewPaginationQuery` with `{count, cursor, scale, id}` returns `data.node.grid_media`, at most 14 photos per request whatever `count` is. `scale: 8` makes `image.uri` full size. The same query lists the images of a post (photo links with `set=pcb.<post>`) when `id` is base64 of `mediaset:pcb.<post>`. Match a cover to its photo by the `<n>_<n>_<n>` file ID.
- **Requests**: A response with "missing_required_variable_value" warnings usually still has the data, but the query then fails about 2% of the time. Count the warnings to find which variables are required; the rest can be left out. Keep both `__a=1` and `__comet_req=15`: without them recent photos come back as another file with a different file ID. `CometTahoeRootQuery` serves reels too. Stories (`/stories/<bucket>/<card>`) need a login. The current `StoriesSuspenseContentPaneRootWithEntryPointQuery` requires ~25 `__relay_internal__` variables; the old `doc_id` in the plugin needs only `bucketID`, `initialBucketID` and `initialLoad`, and doesn't mark stories as seen.
- **Videos in posts and albums**: `grid_media` lists them as `__typename: "Video"` with only a still image; the file needs a separate video query. In a post with several items the video's link is `/<user>/videos/pcb.<post>/<video>`.
- **Ads**: The picture links to `l.facebook.com` and has no photo page. The `ctp` parameter of image URLs (size limit) isn't covered by the signature, so removing it gives the original size; `stp` can't be changed.
- **Persisted query IDs**: Old `doc_id`s keep working for years. To find a new one, search the page's JS bundles for `<QueryName>_facebookRelayOperation`.

## Flickr (`plugins/flickr.js`)
- `/photo.gne?id=<photo id>` redirects to the page of a photo when its owner is unknown, as for the thumbnails on `/map`.

## Gemini (`plugins/gemini.js`)
- `plugins/google_a.js` handles pathname-scoped `=s0` rewriting (preserving `?authuser=...`) and bare `/gg/`/`/rd-` paths, while `plugins/gemini.js` handles Gemini-specific `blob:https://gemini.google.com/` URLs, already-`=s0` downscaled thumbnails, card overlays (`[data-test-id="image-card"]`, `button.image-button`), and skipping `.generated-image-controls` and lightbox dialogs.

## Instagram (`plugins/instagram.js`)
- **`/api/v1/` REST endpoints are retired**: Every call returns a 404 HTML `not-logged-in` wall (including `feed/reels_tray` and `media/<id>/info`). Before blaming DOM selectors when hover does nothing, replay the exact request from page `evaluate` on `instagram.com` to inspect status/shape.
- **Posts (photos, carousels, reels)**: Served inside the HTML of `/p/<shortcode>/` (requires an HTML `accept: text/html…` header). Its `<script>` JSON blocks embed `xdt_api__v1__media__shortcode__web_info.items[0]` with REST-shaped `carousel_media`, `video_versions`, and `image_versions2` for photos, carousels, and reels alike (`/reel/<shortcode>/` does not embed it).
- **Stories & highlights**: Served inside the HTML of `/stories/highlights/<id>/` and `/stories/<username>/` (requires an HTML `accept: text/html…` header; live DOM strips those `<script>` tags after Comet boots). Pre-filter `<script>` blocks on `xdt_api__v1__feed__reels_media` before `JSON.parse`, and match the target reel by `node.id` / `node.user` (connections include adjacent preloaded reels). `/stories/<username>/` accepts usernames directly, so story tray circles extract the username from the circle DOM and fetch `/stories/<username>/` directly.
- **Feed carousels**: Slides are `ul > li` (Instagram renders only the slides around the current one, plus an empty 1px sentinel `li`, positioning each slide via `transform: translateX(k * width)`), and the `button._afxw` Next / `button._afxv` Go back arrows are siblings of that `ul`. `showPostMedia()` must never let `frame` grow past one slide (stop climbing at `el.tagName === 'UL' || el.querySelector('header, section, ul')`), or a hover that starts on an arrow tags the whole container and the arrows zoom. Key `resolved` per frame (slide), not per `<article>`, so later slides still resolve; `postMedia()` is cached, so this costs no extra fetch. Read the slide's 0-based album index from its `<li>`'s `translateX / width` (`DOMMatrix(getComputedStyle(slide).transform).m41`) and set `hoverZoomGalleryIndex` directly, since `hoverZoom.prepareLink()` always resets it to 0.
- **Opened posts & comments**: Inside `[role="dialog"]`, Instagram wraps comment `<li class="_a9zj">` elements in `<div role="button">`, and standalone `/reel/` overlays also use `<div role="button">`. `onHover()` must exit early inside `[role="dialog"]`, skip avatar/story circles on post/reel pages, and require compact single-avatar circles (`<= 120×140`, no nested `<li>`).
- **GraphQL replay** (for data not embedded in HTML): Extract `fb_dtsg` (`["DTSGInitialData",[],{"token":…}`) and `lsd` (`["LSD",[],{"token":…}`) from page HTML, then `POST /api/graphql` (`fb_dtsg`, `lsd`, `doc_id`, `variables`, `__a=1&__d=www`, `__user=0`, `x-ig-app-id`). Relay queries require their pinned `__relay_internal__pv__*` flags — capture them via `page.on('request')`. `PolarisProfilePageContentQuery` requires numeric `pk` (not username) and returns 1080px `hd_profile_pic_url_info.url`; profiles are reachable at `/<pk>/` and expose `"profile_id":"<pk>"`.
- **URLs, shortcodes & throttling**: CDN URLs are `oh`-signed (size params `stp`/`ig_cache_key` cannot be rewritten). Media ID = first 11 chars of any shortcode decoded in base-64 (`mediaId()`). Private accounts use 29–39 char codes and client-rendered shells without `og:` meta. Burst probing triggers 404 walls indistinguishable from missing IDs — pace requests and include a known-good control ID.
- **Live test profiles**: `paperboyo`, `liminalsp3ces`, `github`.
- **Known unfixed issue**: "Followed by" facepile chips share one `<a href="/…/followers/…">` ancestor (outermost `.hoverZoomLink` wins), so all 3 avatars zoom the same 150×150 image. Fix requires tagging the 32px `role="button"`/`role="link"` wrappers instead and resolving full-size avatars via `hd_profile_pic_url_info`.

## Lemon8 (`plugins/lemon8.js`)
- `<post URL>&_data=routes/$user_link_name_.$article_id` returns the data of a post as one JSON object per line. The post (`$ArticleDetail+<id>`) is either in the first line or in a later one that starts with `data:`.

## Qwant (`plugins/qwant.js`)
- The API (DataDome) refuses repeated requests, so the `qwant` hook in `js/hoverZoomPageHook.js` reads the full size address from the React props around the result. To test, answer `api.qwant.com/v3/search/images` with a saved response.

## Reddit (`plugins/reddit.js`)
- **Albums and search in the new design**: `/comments/<id>/.json` often answers 403 on www.reddit.com, so don't depend on it there. `gallery-carousel li` already holds every picture (later pages in `data-lazy-src`, sometimes on `cf.preview.redd.it`), but only full GIFs, not their mp4 versions. Search results only have a 140px preview; the post's HTML page has the real media in `shreddit-post`. An invisible link covers the whole result row, so titles never get mouse events. old.reddit.com needs a login.
- **Videos in the new design**: The signed `src` of `shreddit-player` can go up to 1080p, while the unsigned `v.redd.it/<id>/HLSPlaylist.m3u8` stops at 720p.
- **Imgur videos** can't be displayed: Reddit's `media-src` policy only allows its own hosts. The `.gif` version is no replacement, it's either a still picture or over 100 MB.
- **Old design**: Titles and thumbnails link straight to the media, so `plugins/default.js` and other plugins cover most posts.

## RedNote / Xiaohongshu (`plugins/rednote.js`)
- **Post data**: A card only has the cover. The `rednote` hook in `js/hoverZoomPageHook.js` finds the site's own function for `/api/sns/web/v1/feed` in its webpack modules, which signs the request. The site calls the same API for its video preview after 200 ms of hovering. An opened post has all its images in the page.
- **Refused requests** (HTTP 461) start the site's CAPTCHA and the promise never settles, hence the time limit and the pause after a failure.
- **Original images**: `https://sns-i11.rednotecdn.com/<file id>` without a signature. The `*.xhscdn.com` servers answer 403 when the Referer is rednote.com.
- **Testing without an account**: Desktop pages redirect to the login, but shared posts (`/discovery/item/<id>?xsec_token=`) open with a mobile user agent. The real desktop app also runs on fake data: serve the HTML of `/login` for `/explore` and answer `user/me`, `homefeed` and `feed` locally. Let `as.rednote.com` through, otherwise signing takes over a second.

## Shein (`plugins/shein.js`)
- **Pictures of a card**: A product card only has its front picture and the second one it fades in on hover. The requests that return all pictures (`/bff-api/product/get_goods_detail_static_data`, `..._v2`) are in the site's `ANTIIN_URLS` list: without its anti-bot token they answer with a CAPTCHA after one or two products (in a normal browser too), so the plugin only uses what is in the page. An opened product has all pictures in `.thumbs-picture`.
- **Image formats**: The image server has every picture in several formats. `.jpg` is the least compressed.
- **Testing**: Automated browsers can open the home pages, but product and listing pages ask for verification. Test those with a saved page. The carousels on the home page move by themselves, so compare with the card that was under the cursor when it was hovered.

## Twitter / X (`plugins/twitter.js`, `plugins/twitter_a.js`)
- **React wipes `a.className` on hover**: Hovering `a[href*="/status/"]` on `x.com` triggers React to replace the entire `class` attribute (toggling `r-1peqgm7`), deleting `hoverZoomLink`. `plugins/twitter.js` restores `hoverZoomLink` in a capture-phase `mousemove` listener on `document` before core's bubble-phase `documentMouseMove`.
- **Media-grid `<img>` inside `<a>`**: On `f=media` / `/<user>/media`, `<img>` is a descendant of `<a href*="/status/">` and is the direct mouse hit target. Never let `urlReplace` tag status-tile `<img>`s or `*_video_thumb/` URLs with `.hoverZoomLink`, or hover will immediately load the static thumbnail and block async video/album resolution.
- **GIFs and albums**: GIFs link to `/photo/1` with `tweet_video_thumb/` `<img>`s; album tiles render a single `/photo/1` (or `/video/1`) `<a>` with a corner `<svg>` stacked-cards icon. Both must resolve via `hoverZoomTweetMedia` (`cdn.syndication.twimg.com/tweet-result`) rather than being treated as complete single photos from the DOM.

## WhatsApp Web (`plugins/whatsapp.js`)
- **Media comes from the page's own modules**: Files are end-to-end encrypted, so the `whatsapp` hook in `js/hoverZoomPageHook.js` calls `require('WAWeb…')` in the page. The message key and album list are only in React props (`msgKey`, `albumMsgs`) around the element.
- **Stay passive**: Only call `msg.downloadMedia()` with `downloadEvenIfExpensive: false` and `isUserInitiated: false`, as WhatsApp does when it displays a message. `true` can ask the sender's phone to upload expired media again. Never open view-once messages, send receipts or store media in `sessionStorage`.
- **Instant replies**: The hook answers before core handles the mouse move. Calling `displayPicFromElement()` while another link is still in `hoverZoom.currentLink` leaves the old image open.
- **Profile photos**: Either an `<img>` or an SVG `<image>` with `pointer-events: none`. In the chat header a transparent button covers the photo and the name, so the plugin compares positions.
- **Testing**: The login is in IndexedDB, not in cookies; don't copy a linked device's profile. The logged-out page usually has all modules, so fake messages can be added to `MsgCollection` and rendered with the real components while offline. Some visits get a light `/login/` page without them; reload.

## Yandex (`plugins/yandex.js`)
- Shows a CAPTCHA to automated browsers as soon as more results are loaded. Larger copies of an image are only known for the first results (`data-state`); later ones open the address from their link (`img_url`).

## YouTube (`plugins/youtube_a.js`)
- **Video files can't be played directly**: The web clients of `/youtubei/v1/player` return no URLs. The app clients (`ANDROID`, `IOS`) do, but the server answers 403 to `Range: bytes=0-`, which is what `<video>` always sends, and to anything after about the first minute. That's why the plugin displays the embedded player.
- **Embed errors 152/153**: The player refuses to run when the embedding page is on youtube.com (152) or sends no Referer (153). A rule in `ruleset.json` sets a neutral Referer (the player's own domain, so neither the visited page nor HZ+ is revealed). It matches the exact parameters of the plugin's URL, so change both together. Errors 101/150 mean that the owner doesn't allow embedding: core then loads the next source, the thumbnail.
- **Site's own hover preview**: `ytd-video-preview` is a single element placed over the hovered thumbnail, with its own `<a href="/watch?v=…">`. It sometimes doesn't appear at all, even without extensions, so repeat a test before blaming a change.
- **Testing**: In automated browsers playback stops after about a minute and `t=` links beyond that never start. A normally launched browser isn't affected.
- **Reddit posts**: The post's link is only in `shreddit-post[content-href]`. In compact view the outer `div[slot="thumbnail"]` is 0×0, so tag the inner `div[data-testid="post-thumbnail"]`.
