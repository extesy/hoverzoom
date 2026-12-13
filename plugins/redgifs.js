var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'redgifs.com',
    version: '0.5',

    prepareImgLinks: function(callback) {
        var self = this;
        var res = [];
        var name = this.name;
        var cache = self.cache || (self.cache = new Map());
        var apiUrl = 'https://api.redgifs.com/v2';

        function getToken() {
            if (!self.tokenPromise) {
                self.tokenPromise = new Promise((resolve) => {
                    chrome.runtime.sendMessage({
                        action: 'ajaxGet',
                        url: `${apiUrl}/auth/temporary`,
                    }, (response) => {
                        try {
                            const token = JSON.parse(response)?.token;
                            if (token) return resolve(token);
                        } catch {}
                        self.tokenPromise = null;
                        resolve(null);
                    });
                });
            }
            return self.tokenPromise;
        }

        async function fetchGif(gfyId, retried) {
            const tokenPromise = getToken();
            const token = await tokenPromise;
            if (!token) return null;
            const response = await new Promise((resolve) => {
                chrome.runtime.sendMessage({
                    action: 'ajaxGet',
                    url: `${apiUrl}/gifs/${gfyId}`,
                    headers: [{ header: 'Authorization', value: `Bearer ${token}` }],
                }, resolve);
            });
            if (!response) {
                if (!retried) {
                    if (self.tokenPromise === tokenPromise) self.tokenPromise = null;
                    return fetchGif(gfyId, true);
                }
                return null;
            }
            try {
                return JSON.parse(response)?.gif || null;
            } catch {
                return null;
            }
        }

        $(document).off('mouseenter.hzRedgifs').on('mouseenter.hzRedgifs', 'a[href*="redgifs.com/"]', async function () {
            const link = $(this);
            const m = this.href.match(/redgifs\.com\/(?:[a-z]{2}\/)?(?:(?:watch|ifr|i)\/)?([a-z0-9]+)(?:\.\w+)?\/?(?:[?#]|$)/i);
            if (!m) return;
            const gfyId = m[1];
            const data = link.data();
            if (data.hoverZoomRedgifsId === gfyId || data.hoverZoomRedgifsPending === gfyId) return;
            data.hoverZoomRedgifsPending = gfyId;
            const gif = cache.get(gfyId) || await fetchGif(gfyId, false);
            delete data.hoverZoomRedgifsPending;
            if (!gif || !gif.urls) return;
            cache.set(gfyId, gif);
            const src = options.zoomVideos ? (gif.urls.hd || gif.urls.sd) : (gif.urls.gif || gif.urls.poster || gif.urls.thumbnail);
            if (!src) return;
            data.hoverZoomRedgifsId = gfyId;
            data.hoverZoomSrc = [src];
            callback(link, name);
            hoverZoom.displayPicFromElement(link);
        });

        // sample:   https://thumbs2.redgifs.com/StickySereneMoray-small.jpg
        // fullsize: https://thumbs2.redgifs.com/StickySereneMoray-large.jpg
        hoverZoom.urlReplace(res,
            'img[src]',
            /-(small|medium)/,
            '-large'
        );

        // mobile version:   https://thumbs2.redgifs.com/CookedUprightAfricanparadiseflycatcher-mobile.mp4
        // best quality version: https://thumbs2.redgifs.com/CookedUprightAfricanparadiseflycatcher.mp4
        $('video:not(.hoverZoomMouseover)').addClass('hoverZoomMouseover').one('mouseover', function() {
            let link = $(this);
            let src = this.src;
            if (src == "") {
                let srcs = $(this).find('source[src]');
                if (srcs.length != 1) return;
                src = srcs[0].src;
            }
            let videoUrlMobile = src;
            let videoUrlBestQuality = videoUrlMobile.replace('-mobile', '');
            let videoUrl = videoUrlMobile + '.video';
            if (link.data().hoverZoomSrc == undefined) {
                link.data().hoverZoomSrc = []
            }
            if (link.data().hoverZoomSrc.indexOf(videoUrl) == -1) {
                link.data().hoverZoomSrc.unshift(videoUrl);
            }
            videoUrl = videoUrlBestQuality + '.video';
            if (link.data().hoverZoomSrc == undefined) {
                link.data().hoverZoomSrc = []
            }
            if (link.data().hoverZoomSrc.indexOf(videoUrl) == -1) {
                link.data().hoverZoomSrc.unshift(videoUrl);
            }
            callback(link, name);
            hoverZoom.displayPicFromElement(link);
        });

        if (res.length) {
            callback($(res), name);
        }
    }
});
