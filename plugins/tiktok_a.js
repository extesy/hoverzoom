var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'tiktok_a',
    version: '1.9',
    prepareImgLinks: function () {
        const self = this;
        const cache = self.cache || (self.cache = new Map());
        const pausedVideos = self.pausedVideos || (self.pausedVideos = []);
        const rePost = /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[^/?#]+\/(?:video|photo)\/\d+/;
        const reShort = /^https?:\/\/(?:v[mt]\.tiktok\.com\/|(?:www\.|m\.)?tiktok\.com\/t\/)[^/?#]+/;
        const reLive = /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[^/?#]+\/live(?:[/?#].*)?$/;
        const reProfile = /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[^/?#]+\/?(?:[?#].*)?$/;

        function fetchPage(url, cb) {
            try {
                if (new URL(url).origin === location.origin) {
                    fetch(url, { credentials: 'include' })
                        .then(r => (r.ok ? r.text() : null))
                        .then(cb)
                        .catch(() => cb(null));
                    return;
                }
            } catch {}
            chrome.runtime.sendMessage({ action: 'ajaxRequest', method: 'GET', url }, cb);
        }

        function extractScriptJson(html, scriptId) {
            if (!html) return null;
            const re = new RegExp(`<script[^>]*\\bid=["']${scriptId}["'][^>]*>([\\s\\S]*?)<\\/script>`);
            const m = html.match(re);
            if (!m) return null;
            try {
                return JSON.parse(m[1]);
            } catch {
                return null;
            }
        }

        function extractPostResult(html) {
            const j = extractScriptJson(html, '__UNIVERSAL_DATA_FOR_REHYDRATION__');
            const detail = j && j.__DEFAULT_SCOPE__ && j.__DEFAULT_SCOPE__['webapp.video-detail'];
            const item = detail && detail.itemInfo && detail.itemInfo.itemStruct;
            if (!item) return null;
            const caption = (detail.shareMeta && detail.shareMeta.title) || item.desc || '';
            const images = item.imagePost && item.imagePost.images;
            if (images && images.length) {
                const gallery = images
                    .map(img => img.imageURL && img.imageURL.urlList && img.imageURL.urlList[0])
                    .filter(Boolean)
                    .map(url => [url]);
                if (!gallery.length) return null;
                return { gallery, captions: gallery.map(() => caption) };
            }
            const v = item.video;
            const videoUrl = v && (v.playAddr || v.downloadAddr || (v.bitrateInfo && v.bitrateInfo[0] && v.bitrateInfo[0].PlayAddr && v.bitrateInfo[0].PlayAddr.UrlList && v.bitrateInfo[0].PlayAddr.UrlList[0]));
            return videoUrl ? { src: videoUrl + '.video', caption } : null;
        }

        function extractProfileResult(html) {
            const j = extractScriptJson(html, '__UNIVERSAL_DATA_FOR_REHYDRATION__');
            const user = j && j.__DEFAULT_SCOPE__ && j.__DEFAULT_SCOPE__['webapp.user-detail'] && j.__DEFAULT_SCOPE__['webapp.user-detail'].userInfo && j.__DEFAULT_SCOPE__['webapp.user-detail'].userInfo.user;
            return user && user.avatarLarger ? { src: user.avatarLarger, caption: user.nickname || '' } : null;
        }

        function extractLiveResult(html) {
            const j = extractScriptJson(html, 'SIGI_STATE');
            const liveRoom = j && j.LiveRoom && j.LiveRoom.liveRoomUserInfo && j.LiveRoom.liveRoomUserInfo.liveRoom;
            if (!liveRoom || !liveRoom.streamData || !liveRoom.streamData.pull_data) return null;
            try {
                const streamData = JSON.parse(liveRoom.streamData.pull_data.stream_data);
                const hls = streamData && streamData.data && streamData.data.origin && streamData.data.origin.main && streamData.data.origin.main.hls;
                return hls ? { src: hls, caption: liveRoom.title || '' } : null;
            } catch {
                return null;
            }
        }

        function pauseCardVideo(video, container) {
            if (!video || video.paused || pausedVideos.some(entry => entry[0] === video)) return;
            pausedVideos.push([video, container]);
            video.pause();
            $(container).one('mouseleave.hzTikTokResume', resumePausedVideos);
            watchViewerClose();
        }

        function resumePausedVideos() {
            const viewerOpen = !!document.querySelector('#hzViewer > *');
            for (let i = pausedVideos.length - 1; i >= 0; i--) {
                const [video, container] = pausedVideos[i];
                if (viewerOpen && container.matches(':hover')) continue;
                pausedVideos.splice(i, 1);
                if (video.isConnected) video.play().catch(() => {});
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
                self.viewerObserver = new MutationObserver(function () {
                    if (!document.getElementById('hzViewer')) return;
                    self.viewerObserver.disconnect();
                    self.viewerObserver = null;
                    watchViewerClose();
                });
                self.viewerObserver.observe(document.body, { childList: true });
            }
        }

        function getCardVideo(el) {
            const heroCard = el.closest('[data-e2e^="explore-hero-card-"]');
            return el.querySelector('video') || (heroCard && heroCard.querySelector('video'));
        }

        function getHeroVideoId(el) {
            const card = el.closest('[data-e2e^="explore-hero-card-"]') || el;
            const wrapper = card.querySelector('[id^="xgwrapper-"]');
            const m = wrapper && wrapper.id.match(/(\d{15,})$/);
            return m ? m[1] : null;
        }

        function applyResult($link, cacheKey, result) {
            const data = $link.data();
            if (result.gallery) {
                data.hoverZoomGallerySrc = result.gallery;
                data.hoverZoomGalleryCaption = result.captions;
                data.hoverZoomGalleryIndex = 0;
            } else {
                data.hoverZoomSrc = [result.src];
                data.hoverZoomCaption = result.caption;
                data.hoverZoomSrcIndex = 0;
            }
            data.hoverZoomTikTokKey = cacheKey;
            $link.addClass('hoverZoomLink');
            if (data.hoverZoomMouseOver) {
                const el = $link[0];
                pauseCardVideo(getCardVideo(el), el);
                hoverZoom.displayPicFromElement($link);
            }
        }

        function resolveAndApply($link, cacheKey, fetchUrl, extractor) {
            const data = $link.data();
            if (data.hoverZoomTikTokKey === cacheKey && $link.hasClass('hoverZoomLink')) {
                pauseCardVideo(getCardVideo($link[0]), $link[0]);
                return;
            }

            const cached = cache.get(cacheKey);
            if (cached === 'pending') return;
            if (cached) {
                applyResult($link, cacheKey, cached);
                return;
            }

            cache.set(cacheKey, 'pending');
            fetchPage(fetchUrl, function (html) {
                const result = extractor(html);
                if (!result) {
                    cache.delete(cacheKey);
                    return;
                }
                cache.set(cacheKey, result);
                applyResult($link, cacheKey, result);
            });
        }

        function onEnter() {
            const $link = $(this);
            const data = $link.data();
            data.hoverZoomMouseOver = true;

            if (this.hasAttribute('data-hero-cover')) {
                const videoId = getHeroVideoId(this);
                if (videoId) {
                    const url = `https://www.tiktok.com/@_/video/${videoId}`;
                    resolveAndApply($link, url, url, extractPostResult);
                    return;
                }
                if (data.hoverZoomObserver) return;
                const card = this.closest('[data-e2e^="explore-hero-card-"]') || this;
                const obs = new MutationObserver(() => {
                    const id = getHeroVideoId(this);
                    if (!id) return;
                    obs.disconnect();
                    delete data.hoverZoomObserver;
                    if (!data.hoverZoomMouseOver) return;
                    const url = `https://www.tiktok.com/@_/video/${id}`;
                    resolveAndApply($link, url, url, extractPostResult);
                });
                data.hoverZoomObserver = obs;
                obs.observe(card, { childList: true, subtree: true, attributes: true, attributeFilter: ['id'] });
                return;
            }

            const href = this.href;
            if (!href || href.indexOf('tiktok.com/') === -1) return;

            let fetchUrl = null;
            let cacheKey = null;
            let extractor = null;

            if (rePost.test(href) || reShort.test(href)) {
                cacheKey = href.split(/[?#]/)[0];
                fetchUrl = cacheKey.replace('/photo/', '/video/');
                extractor = extractPostResult;
            } else if (reLive.test(href)) {
                cacheKey = href.split(/[?#]/)[0];
                fetchUrl = cacheKey;
                extractor = extractLiveResult;
            } else if (reProfile.test(href)) {
                cacheKey = href.split(/[?#]/)[0];
                fetchUrl = cacheKey;
                extractor = extractProfileResult;
            } else {
                return;
            }

            resolveAndApply($link, cacheKey, fetchUrl, extractor);
        }

        function onLeave() {
            const data = $(this).data();
            data.hoverZoomMouseOver = false;
            if (data.hoverZoomObserver) {
                data.hoverZoomObserver.disconnect();
                delete data.hoverZoomObserver;
            }
        }

        if (self.onVideoPlay) {
            document.removeEventListener('play', self.onVideoPlay, true);
        }
        self.onVideoPlay = function (event) {
            const video = event.target;
            if (!(video instanceof HTMLVideoElement)) return;
            const heroCard = video.closest('[data-e2e^="explore-hero-card-"]');
            const container = video.closest('.hoverZoomLink') || (heroCard && heroCard.querySelector('[data-hero-cover].hoverZoomLink'));
            // links on other sites are tagged by other plugins
            if (!container || !$(container).data().hoverZoomMouseOver || !$(container).data().hoverZoomTikTokKey) return;
            pauseCardVideo(video, container);
        };
        document.addEventListener('play', self.onVideoPlay, true);

        $(document)
            .off('mouseenter.hzTikTok mouseleave.hzTikTok')
            .on('mouseenter.hzTikTok', 'a[href], [data-hero-cover]', onEnter)
            .on('mouseleave.hzTikTok', 'a[href], [data-hero-cover]', onLeave);
    }
});
