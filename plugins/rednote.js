var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'RedNote',
    version: '1.0',
    previewObserver: null,
    pausedPreview: null,

    prepareImgLinks: function (callback) {
        injectPageHook(this, 'rednote');

        var res = [];
        const COVER = 'section.note-item a.cover';
        const IMAGE = 'img[src*="//sns-"]';

        // sample:   https://sns-webpic-i10.rednotecdn.com/202612281025/<hash>/notes_pre_post/1040g3k031gnnp92sji005oacgrb0j5ltkm2hu1o!nd_dft_wlteh_webp_3
        // original: https://sns-i11.rednotecdn.com/notes_pre_post/1040g3k031gnnp92sji005oacgrb0j5ltkm2hu1o (most other servers refuse rednote.com)
        // sample:   https://sns-avatar-qc.rednotecdn.com/avatar/636b3d62565747ca2c6ea61b.jpg?imageView2/2/w/120/format/jpg
        // original: https://sns-avatar-qc.rednotecdn.com/avatar/636b3d62565747ca2c6ea61b.jpg
        const SEARCH = [/^https?:\/\/(?!sns-avatar)[^/]+\/(\d{12}\/[0-9a-f]{32}\/)?/, /[!?].*/];
        const REPLACE = ['https://sns-i11.rednotecdn.com/', ''];
        const getImageUrls = url => [SEARCH.reduce((full, search, i) => full.replace(search, REPLACE[i]), url), url.replace('http:', 'https:')];

        const display = (link, gallery, index) => {
            const data = link.data();
            data.hoverZoomGallerySrc = gallery.length > 1 ? gallery : undefined;
            data.hoverZoomGalleryIndex = index;
            data.hoverZoomSrc = gallery[index];
            data.hoverZoomSrcIndex = 0;
            link.addClass('hoverZoomLink');
            hoverZoom.displayPicFromElement(link);
        };

        // avatars and pictures in comments
        hoverZoom.urlReplace(res, `${IMAGE}:not([src*="//sns-translate"], ${COVER} *, .swiper-slide *)`, SEARCH, REPLACE);
        callback($(res), this.name);

        $(document).off('.hzRedNote')
            // opened post: all its images are in the page
            .on('mouseenter.hzRedNote', `.swiper-slide ${IMAGE}`, function () {
                const urls = $(this).closest('.swiper-wrapper').find(`.swiper-slide:not(.swiper-slide-duplicate) ${IMAGE}`).get().map(img => img.src);
                display($(this), urls.map(getImageUrls), Math.max(0, urls.indexOf(this.src)));
            })
            // card of a post: only the cover is in the page
            .on('mouseenter.hzRedNote', COVER, function () {
                const link = $(this);
                if (link.data().hoverZoomRedNoteHref === this.href) return;
                link.removeClass('hoverZoomLink').removeData();
                // the site waits as long before it requests its own preview
                setTimeout(() => {
                    if (!this.matches(':hover')) return;
                    const params = new URLSearchParams(this.search);
                    const detail = { id: this.pathname.split('/').pop(), token: params.get('xsec_token'), source: params.get('xsec_source') };
                    this.dispatchEvent(new CustomEvent('hzRedNote', { bubbles: true, detail: JSON.stringify(detail) }));
                }, 200);
            })
            .on('hzRedNoteMedia.hzRedNote', event => {
                const cover = event.target;
                const { id, images, videos } = JSON.parse(event.originalEvent.detail);
                if (!cover.pathname.endsWith(id)) return; // the card displays another post now
                const link = $(cover);
                link.data().hoverZoomRedNoteHref = cover.href;
                const coverUrl = cover.querySelector(IMAGE)?.src;
                if (videos.length) display(link, [videos.map(url => url.replace('http:', 'https:'))], 0);
                else if (images.length) display(link, images.map(getImageUrls), 0);
                else if (coverUrl) display(link, [getImageUrls(coverUrl)], 0);
            });

        if (!this.previewObserver) {
            const syncPreview = () => this.syncSitePreview();
            this.previewObserver = new MutationObserver(syncPreview);
            this.previewObserver.observe(document.body, { childList: true });
            document.addEventListener('playing', syncPreview, true);
        }
    },

    // Pauses the preview that the site plays on hover while HZ+ displays the video
    syncSitePreview: function () {
        const viewer = document.getElementById('hzViewer');
        if (!viewer) return;
        this.previewObserver.observe(viewer, { childList: true });

        if (viewer.querySelector('video')) {
            const video = document.querySelector('section.note-item video');
            if (video && !video.paused) {
                video.pause();
                this.pausedPreview = video;
            }
        } else if (this.pausedPreview) {
            // if the cursor is elsewhere then the site has already closed its preview
            if (this.pausedPreview.closest('section.note-item a.cover:hover')) this.pausedPreview.play().catch(() => {});
            this.pausedPreview = null;
        }
    }
});
