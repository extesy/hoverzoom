var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'Instagram',
    version: '1.1',
    favicon: 'instagram.svg',
    api: new Map(),          // url -> promise of the picked api payload (bounded, failures dropped)
    pausedVideos: [],        // [video, container] pairs paused behind a preview
    viewerObserver: null,
    resolved: new WeakSet(), // media already resolved (or being resolved): posts and story circles
    hoverBound: false,

    prepareImgLinks: function () {
        const self = this;

        // Instagram serves media through signed CDN urls (the stp/oh/oe parameters are
        // part of the signature), so they can't be rewritten to another size. Photos
        // don't need that anyway: the <img> the page renders already points at the full
        // resolution file — it is only scaled down with CSS — in the feed as well as in
        // profile, reel and collection grids. The rest of a post, i.e. the other album
        // items, the video stream and the stories, is delivered to Instagram's own player
        // alone, so it is resolved on hover: stories from the items the stories viewer page
        // embeds in its html, posts from the media api (retired: /api/v1 answers 404 and
        // posts fall back to the page's own photo). The media api takes the media id, which
        // is the first 11 characters of the post code in base64.
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
        const webAppId = '936619743392459';   // identifies Instagram's web client to its api
        const apiQuery = '__a=1&__d=dis';     // client display params of the remaining /api/v1 calls
        const shortcodeRe = /\/(?:p|reel|reels)\/([A-Za-z0-9_-]+)\/?(?:[?#]|$)/;
        const postPageRe = /^\/(?:[^/?#]+\/)?(?:p|reel|reels)\/([A-Za-z0-9_-]+)(?:\/|$)/;
        const cacheLimit = 200;               // entries kept, the oldest are dropped first
        let observedHref = location.href;     // the page the resolved cache belongs to

        function mediaId(shortcode) {
            let id = 0n;
            for (const char of shortcode)
                id = id * 64n + BigInt(alphabet.indexOf(char));
            return id;
        }

        // Instagram's media apis, memoized per url. The calls are plain same-origin
        // fetches from the page: requests relayed through the extension background come
        // from a foreign origin, and Instagram's session cookies ("Lax") aren't sent to
        // those, so the api answers with the login page instead of the media.
        function apiMedia(url, pick, headers) {
            if (!self.api.has(url)) {
                if (self.api.size >= cacheLimit) self.api.delete(self.api.keys().next().value);
                self.api.set(url, fetch(url, {
                        headers: headers || { 'x-ig-app-id': webAppId }, credentials: 'include'
                    })
                    .then(response => response.ok ? response.text().then(pick) : null)
                    .catch(() => null)
                    .then(value => {
                        if (!value) self.api.delete(url);   // a failed call is not worth keeping
                        return value;
                    }));
            }
            return self.api.get(url);
        }

        function apiJson(url, pick) {
            return apiMedia(url, text => {
                let data;
                try { data = JSON.parse(text); } catch { return null; }
                return pick(data);
            });
        }

        // The media code is the first 11 characters of a post code whatever its length:
        // posts of private accounts are linked with long signed codes whose tail is only the
        // signature (and the post page's meta no longer names the post at all).
        function postMedia(shortcode) {
            return apiJson(`/api/v1/media/${mediaId(shortcode.slice(0, 11))}/info/?${apiQuery}`, data => data.items ? data.items[0] : null);
        }

        const reelsKey = 'xdt_api__v1__feed__reels_media';

        // The stories of a reel: a highlight, or a user's active stories.
        // Instagram retired the /api/v1/feed/reels_media/ REST endpoint — it answers 404
        // even for the web client's own calls — but the stories viewer document embeds
        // the same items in its JSON script blocks. The document must be fetched with an
        // HTML Accept header: Instagram serves a lighter shell without media otherwise.
        function reelMedia(id) {
            const target = String(id);
            const path = target.startsWith('highlight:')
                ? `/stories/highlights/${encodeURIComponent(target.slice('highlight:'.length))}/`
                : `/stories/${encodeURIComponent(target)}/`;
            return apiMedia(path, text => {
                if (!text.includes(reelsKey)) return null;
                let fallback = null;
                for (const block of text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
                    if (!block[1].includes(reelsKey)) continue;
                    let payload;
                    try { payload = JSON.parse(block[1]); } catch { continue; }
                    const found = reelItems(payload, target);
                    if (found.exact) return found.exact;
                    fallback = fallback || found.fallback;
                }
                return fallback;
            }, { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' });
        }

        // Extract one reel's items from embedded xdt_api__v1__feed__reels_media[__connection]
        // payloads, matching `target` (highlight:<id>, username, or user pk) so preloaded
        // adjacent reels aren't merged into the hovered highlight or story.
        function reelItems(node, target) {
            const want = target.toLowerCase();
            const bareId = want.startsWith('highlight:') ? want.slice('highlight:'.length) : want;
            const matches = reel => {
                const reelId = reel.id != null ? String(reel.id).toLowerCase() : '';
                if (reelId === want || reelId === bareId) return true;
                const user = reel.user;
                return Boolean(user && [user.username, user.pk, user.id]
                    .some(v => v != null && String(v).toLowerCase() === want));
            };
            let fallback = null;
            const stack = [node];
            while (stack.length) {
                const current = stack.pop();
                if (!current || typeof current !== 'object') continue;
                const connection = current['xdt_api__v1__feed__reels_media__connection'];
                const direct = current['xdt_api__v1__feed__reels_media'];
                const reels = connection && Array.isArray(connection.edges)
                    ? connection.edges.map(edge => edge && edge.node)
                    : direct && Array.isArray(direct.reels_media) ? direct.reels_media : null;
                if (reels) {
                    const nonEmpty = reels.filter(reel => reel && Array.isArray(reel.items) && reel.items.length);
                    const exact = nonEmpty.find(matches);
                    if (exact) return { exact: exact.items, fallback };
                    if (nonEmpty.length && !fallback) fallback = nonEmpty[0].items;
                }
                for (const value of Object.values(current))
                    if (value && typeof value === 'object' && value !== connection && value !== direct) stack.push(value);
            }
            return { exact: null, fallback };
        }

        // the stories of a name: the tray carries the user ids of the names it shows
        function trayStories(names) {
            return apiJson(`/api/v1/feed/reels_tray/?${apiQuery}`, data => data.tray || []).then(tray => {
                const reel = (tray || []).find(entry => entry.user && names.some(name =>
                    name && name.toLowerCase() === String(entry.user.username).toLowerCase()));
                return reel && (reel.items && reel.items.length ? reel.items : reelMedia(reel.user.username || reel.user.pk || reel.user.id));
            });
        }

        // the user name of the profile being viewed, if any
        function profileUsername() {
            const match = location.pathname.match(/^\/([^/?#]+)(?:\/(?:reels|tagged|saved))?\/?$/);
            return match && !/^(p|reel|reels|stories|explore|direct|accounts)$/i.test(match[1]) ? match[1] : null;
        }

        // the words of a picture's description: a user name is one of them, whatever the
        // page language says around it
        function namesIn(alt) {
            return alt.split(/[^A-Za-z0-9._]+/);
        }

        // a post's own photo: Instagram serves it from scontent-*.cdninstagram.com or, in
        // some regions, from instagram.*.fna.fbcdn.net. Profile pictures (the -19 CDN
        // variant) are not post media.
        const photoSelector = 'img[src*="cdninstagram"]:not([src*="-19/"]), img[src*="fbcdn.net"]:not([src*="-19/"])';

        // candidates of one media item: its video stream, or its full resolution photo.
        // Items with neither (empty or pending carousel slots) yield nothing
        function mediaSrc(media) {
            const video = media.video_versions && media.video_versions[0];
            const photo = media.image_versions2 && media.image_versions2.candidates && media.image_versions2.candidates[0];
            return video ? [video.url + '.video'] : photo ? [photo.url] : [];
        }

        // an album's or story's items that carry media: one empty slot must not take down the gallery
        function mediaSrcs(items) {
            return items.map(mediaSrc).filter(srcs => srcs.length);
        }

        // an opened post (the modal viewer or a standalone /p/ or /reel/ page) already
        // displays its media in Instagram's own viewer, so don't overlap it with a preview.
        // Thumbnail tiles linking to other posts (e.g. "More posts from ...") still zoom.
        function isOpenedPost(post) {
            if (!post.matches('a[href]')) {
                return Boolean(post.closest('[role="dialog"]')) || postPageRe.test(location.pathname);
            }
            const pageShortcode = (location.pathname.match(postPageRe) || [])[1];
            const linkShortcode = ((post.getAttribute('href') || '').match(shortcodeRe) || [])[1];
            return Boolean(pageShortcode && linkShortcode && pageShortcode === linkShortcode);
        }

        // the hover target is resolved on demand: feeds re-render their media while
        // scrolling, and overlays cover the tiles' links, so nothing is tagged up front
        function onHover(event) {
            const hit = event.target;
            if (!hit.closest || hit.closest('#hzViewer')) return;   // our viewer
            if (observedHref !== location.href) {    // client-side navigation: the cache belongs to the old page
                observedHref = location.href;
                self.resolved = new WeakSet();
            }

            // the feed's own video would keep playing behind the preview. The hover event
            // itself proves the pointer sits on this post, so pause right away: waiting for
            // the async resolution was too late and never ran again for a tagged post.
            const post = hit.closest('a[href*="/p/"], a[href*="/reel/"], article');
            if (post && !isOpenedPost(post)) {
                const video = post.matches('a[href]')
                    ? post.querySelector('video')
                    : Array.from(post.querySelectorAll('video')).find(v => pointerIn(v.getBoundingClientRect(), event));
                pauseBehindPreview(video, post);
            }

            if (hit.closest('.hoverZoomLink')) return;   // already zoomable

            const highlight = hit.closest('a[href*="/stories/highlights/"]');
            if (highlight) return showHighlight(highlight);
            const inDialog = Boolean(hit.closest('[role="dialog"]'));
            const reel = !inDialog && profileReelLink(hit, event);
            if (reel) return showPostMedia(hit, event, reel);
            const avatar = !inDialog && profileAvatar(event);
            if (avatar) return showStories(avatar.closest('[role="button"]') || avatar.closest('[role="link"]') || avatar, avatar, profileUsername());
            const circle = hit.closest('[role="button"], [role="link"]');
            const face = circle && !circle.querySelector('article, [role="dialog"]') &&
                circle.querySelector('img[src*="-19/"], img[src*="profile_pic"]');
            const isAvatarCircle = face && !Array.from(circle.querySelectorAll(photoSelector + ', video')).some(el => el !== face);
            if (isAvatarCircle) showStories(circle, face);
            else showPostMedia(hit, event);
        }

        // whether the pointer sits inside an element's box
        function pointerIn(rect, event) {
            return rect.width > 0 && rect.height > 0 &&
                event.clientX >= rect.left && event.clientX <= rect.right &&
                event.clientY >= rect.top && event.clientY <= rect.bottom;
        }

        // the profile picture of the profile being viewed: other pictures can name the
        // same user (sidebars, tagged posts), so the one under the pointer wins
        function profileAvatar(event) {
            const username = profileUsername();
            return username && Array.from(document.querySelectorAll('main img[alt]')).find(image =>
                image.alt.toLowerCase().includes(username.toLowerCase()) &&
                /-19\/|profile_pic/i.test(`${image.alt} ${image.currentSrc || image.src}`) &&
                pointerIn(image.getBoundingClientRect(), event));
        }

        // a tile of a profile's reels tab: the hover overlay sits over the link, so the
        // pointer is often not inside it — take the tile whose box holds the pointer
        function profileReelLink(hit, event) {
            if (!/^\/[^/?#]+\/reels\/?$/.test(location.pathname)) return null;
            const selector = 'a[href*="/reel/"], a[href*="/reels/"]';
            const direct = hit.closest(selector);
            if (direct && shortcodeRe.test(direct.getAttribute('href') || '')) return direct;
            return Array.from(document.querySelectorAll(`main ${selector}`)).find(link =>
                shortcodeRe.test(link.getAttribute('href') || '') &&
                pointerIn(link.getBoundingClientRect(), event)) || null;
        }

        // a highlight link opens the stories it holds
        function showHighlight(link) {
            if (self.resolved.has(link)) return;
            const id = (link.getAttribute('href').match(/highlights\/(\d+)/) || [])[1];
            if (!id) return;
            self.resolved.add(link);
            const retry = () => self.resolved.delete(link);   // nothing to show: allow another hover
            reelMedia(`highlight:${id}`).then(items => {
                const srcs = items && mediaSrcs(items);
                return srcs && srcs.length ? hoverZoom.prepareLink($(link), srcs) : retry();
            }).catch(retry);
        }

        // a story circle — the tray at the top of the feed, or the profile picture of the
        // profile being viewed — opens the stories of the user it belongs to
        function showStories(circle, face, usernameHint) {
            if (self.resolved.has(circle)) return;
            self.resolved.add(circle);
            const names = namesIn(face.alt);
            const viewed = usernameHint || profileUsername();
            const own = viewed && (usernameHint || names.some(name => name.toLowerCase() === viewed.toLowerCase()));
            const stories = own ? reelMedia(viewed) : trayStories(names);
            const retry = () => self.resolved.delete(circle);   // a failed call: allow another hover
            stories.then(items => {
                const srcs = items && mediaSrcs(items);
                // without stories there is still the picture itself to zoom (a single
                // source is passed bare: an array would mean a gallery of candidate-arrays)
                return hoverZoom.prepareLink($(circle), srcs && srcs.length ? srcs : face.currentSrc || face.src);
            }).catch(retry);
        }

        // Instagram re-renders a feed post's media while scrolling and lays the hover
        // overlay over it in a parallel branch of the tree, so nothing can be prepared in
        // advance — the post under the pointer is resolved on hover instead. Its media is
        // the photo or video it holds; profile pictures (Instagram's -19 CDN variant) are
        // not post media.
        function showPostMedia(hit, event, forcedPostLink) {
            // a post is the feed's <article>, or a grid tile's link. The nearest one wins:
            // the saved collection grid wraps all of its tiles in a single <article>, and
            // taking that would resolve every tile to the first post of the grid.
            const post = forcedPostLink || hit.closest('a[href*="/p/"], a[href*="/reel/"], article');
            if (!post || isOpenedPost(post) || self.resolved.has(post)) return;
            const isLink = post.matches('a[href]');
            // a grid tile can hold its media as a plain image or as a background;
            // in a feed <article>, only match media under the pointer (not comments/captions)
            const media = isLink
                ? post.querySelector(photoSelector + ', video') ||
                    (forcedPostLink && post.querySelector('img, [style*="background-image"]'))
                : Array.from(post.querySelectorAll(photoSelector + ', video'))
                    .find(el => pointerIn(el.getBoundingClientRect(), event));

            // the zoom hangs on the post link, or — where the media sits in a plain
            // wrapper, as in the feed — on the element holding both the pointer and the media
            let frame = isLink ? post : null;
            for (let el = hit; !frame && el && el !== post; el = el.parentElement) {
                if (el.querySelector('header, section')) break;
                if (media && el.contains(media)) frame = el;
            }
            if (!media || !frame) return;                 // the pointer is not on the media

            self.resolved.add(post);
            const zoom = srcs => {
                // nothing usable on the page: leave the post unresolved so a later hover retries
                if (Array.isArray(srcs) ? !srcs.length : !srcs) {
                    self.resolved.delete(post);
                    return;
                }
                hoverZoom.prepareLink($(frame), srcs);
            };
            const fallback = () => {                      // the page's own full size photo
                const cover = media.matches(photoSelector) ? media : post.querySelector(photoSelector);
                const background = getComputedStyle(media).backgroundImage.match(/^url\(["']?(.*?)["']?\)$/);
                zoom(cover ? cover.src : media.currentSrc || media.src || (background && background[1]));
            };
            const show = srcs => srcs ? zoom(srcs) : fallback();

            const link = forcedPostLink || (isLink ? post : post.querySelector('a[href*="/p/"], a[href*="/reel/"]'));
            const shortcode = link && ((link.getAttribute('href') || '').match(shortcodeRe) || [])[1];
            // media_type: 1 = photo, 2 = video, 8 = album
            if (shortcode) postMedia(shortcode).then(item => {
                const srcs = item && (item.media_type === 8 ? mediaSrcs(item.carousel_media) : mediaSrc(item)[0]);
                show(srcs && srcs.length ? srcs : null);
            }).catch(fallback);
            else fallback();                          // no post to resolve (e.g. an ad creative)
        }

        if (!self.hoverBound) {
            self.hoverBound = true;
            $(document).on('mouseover', onHover);
        }

        // Videos in the main feed autoplay, so pause one behind its previewed viewer and
        // resume it when the viewer closes. The core fires no viewer events, but it
        // creates #hzViewer on the first zoom and empties it when the preview closes, so
        // watching that node tells us when to resume.
        function pauseBehindPreview(video, container) {
            if (!video || video.paused || self.pausedVideos.some(entry => entry[0] === video)) return;
            self.pausedVideos.push([video, container]);
            video.pause();
            // the viewer can also close while the pointer stays put (close key, an error):
            // leaving the post then resumes the video
            $(container).one('mouseleave', resumePausedVideos);
            watchViewerClose();
        }

        function resumePausedVideos() {
            for (let i = self.pausedVideos.length - 1; i >= 0; i--) {
                const [video, container] = self.pausedVideos[i];
                if (container.matches(':hover')) continue;   // its own preview is opening now
                self.pausedVideos.splice(i, 1);
                video.play().catch(function () {});
            }
        }

        function watchViewerClose() {
            if (self.viewerObserver) return;
            const viewer = document.getElementById('hzViewer');
            if (viewer) {
                self.viewerObserver = new MutationObserver(function () {
                    if (!viewer.firstChild) resumePausedVideos();
                });
                self.viewerObserver.observe(viewer, { childList: true });
            } else {
                // #hzViewer is created by the core on the first zoom
                self.viewerObserver = new MutationObserver(function () {
                    if (!document.getElementById('hzViewer')) return;
                    self.viewerObserver.disconnect();
                    self.viewerObserver = null;
                    watchViewerClose();
                });
                self.viewerObserver.observe(document.body, { childList: true });
            }
        }
    }
});
