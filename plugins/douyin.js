var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'douyin',
    version: '1.1',
    // video id -> promise of its URLs, kept across scans
    videos: {},
    prepareImgLinks: function () {
        // The API only accepts requests signed by the site, but the page of an opened video has the same data
        const getVideoUrls = id => this.videos[id] ??= fetch('/jingxuan?modal_id=' + id)
            .then(response => response.text())
            .then(html => {
                const script = new DOMParser().parseFromString(html, 'text/html').querySelector('#RENDER_DATA');
                const { awemeId, video } = JSON.parse(decodeURIComponent(script.text)).app.videoDetail;
                if (awemeId !== id) return [];
                return video.bitRateList
                    .filter(v => v.format === 'mp4') // the others have no sound
                    // the best H.264 video first: not every browser plays H.265
                    .sort((a, b) => a.isH265 - b.isH265 || b.width - a.width || b.dataSize - a.dataSize)
                    .map(v => v.playAddr[0].src.replace('http:', 'https:') + '.video');
            })
            .catch(() => {
                delete this.videos[id]; // try again on next hover
                return [];
            });

        // <div data-aweme-id="7710114176810866422">
        $(document).off('.hzDouyin').on('mouseenter.hzDouyin', '[data-aweme-id]', async function () {
            const link = $(this), id = this.dataset.awemeId;
            if (link.data().hoverZoomDouyinId === id) return;
            link.removeClass('hoverZoomLink').removeData();

            // the page is large, so skip cards the mouse only passes over
            await new Promise(resolve => setTimeout(resolve, 200));
            if (!this.matches(':hover')) return;
            const urls = await getVideoUrls(id);
            if (!urls.length || this.dataset.awemeId !== id) return;

            Object.assign(link.data(), { hoverZoomDouyinId: id, hoverZoomSrc: urls, hoverZoomSrcIndex: 0 });
            link.addClass('hoverZoomLink');
            hoverZoom.displayPicFromElement(link);
        });
    }
});
