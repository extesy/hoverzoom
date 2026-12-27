var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'youtube_a',
    version: '3.0',
    previewObserver: null,
    pausedPreview: null,

    prepareImgLinks:function (callback) {
        // links inside an embedded player, including the one displayed by HZ+
        if (location.pathname.startsWith('/embed/')) return;

        const name = this.name;
        var res = [];

        // Video files can't be loaded directly (YouTube answers 403), so the embedded player is displayed instead
        $(document).off('mouseover.hzYouTube').on('mouseover.hzYouTube', 'a[href*="/watch?v="], a[href*="/shorts/"], a[href*="youtu.be"], ' +
            'div[ourl*="/watch?v="], div[ourl*="/shorts/"], div[ourl*="youtu.be"], ' + // Bing
            'shreddit-post[content-href*="youtu"] div[data-testid="post-thumbnail"], shreddit-post[content-href*="youtu"] div[slot="post-media-container"]', function() { // Reddit
            const href = this.href || this.getAttribute('ourl') || this.closest('shreddit-post').getAttribute('content-href');
            // samples: https://www.youtube.com/watch?v=NaOiA15Rz5k https://youtu.be/qORYO0atB6g?t=28 https://www.youtube.com/shorts/gmkUDjwRX98
            const id = href.match(/(?:\/watch\?v=|\/youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/)?.[1];
            if (!id) return;

            // samples: t=28 t=28s t=1h2m3s
            const [, h, m, s] = href.match(/[?&]t=(?:(\d+)h)?(?:(\d+)m)?(\d+)?/) || [];
            const start = (h || 0) * 3600 + (m || 0) * 60 + +(s || 0);
            const size = href.includes('/shorts/') ? '720x1280' : '1280x720';
            // ruleset.json matches these parameters. YouTube sees the whole URL: nothing in it should mention HZ+
            const url = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&rel=0&enablejsapi=1&start=${start}#${size}`;

            const link = $(this);
            if (link.data().hoverZoomSrc?.[0] === url) return;
            // the thumbnail is displayed if the owner of the video doesn't allow embedding
            link.data().hoverZoomSrc = [url, `https://i.ytimg.com/vi/${id}/hqdefault.jpg`];
            callback(link, name);
        });

        if (location.hostname === 'www.youtube.com' && !this.previewObserver) {
            const syncPreview = () => this.syncSitePreview();
            this.previewObserver = new MutationObserver(syncPreview);
            this.previewObserver.observe(document.body, { childList: true });
            document.addEventListener('playing', syncPreview, true);
        }

        hoverZoom.urlReplace(res,
            'img[src*="ytimg.com/vi/"], img[src*="ytimg.com/vi_webp/"]',
            /\/([1-9]|default|hqdefault|mqdefault)\.(jpg|webp)/,
            '/0.$2'
        );

        $('a img[data-thumb*="ytimg.com/vi/"]').each(function () {
            var img = $(this);
            img.data().hoverZoomSrc = [this.getAttribute('data-thumb').replace(/\/([1-9]|default|hqdefault|mqdefault)\.jpg/, '/0.jpg')];
            res.push(img);
        });

        callback($(res), this.name);
    },

    // Pauses the preview that youtube.com plays on hover while HZ+ displays the video
    syncSitePreview:function () {
        const viewer = document.getElementById('hzViewer');
        if (!viewer) return;
        this.previewObserver.observe(viewer, { childList: true });

        if (viewer.querySelector('iframe')) {
            const video = document.querySelector('ytd-video-preview video');
            if (video && !video.paused) {
                video.pause();
                this.pausedPreview = video;
            }
        } else if (this.pausedPreview) {
            // if the cursor is elsewhere then the site has already closed its preview
            if (this.pausedPreview.closest('ytd-video-preview:hover')) this.pausedPreview.play().catch(() => {});
            this.pausedPreview = null;
        }
    }
});
