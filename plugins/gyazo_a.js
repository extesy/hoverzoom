var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name: 'gyazo_a',
    version: '1.0',
    prepareImgLinks: function (callback) {
        const pluginName = this.name;
        const res = [];

        // thumbnails
        // sample: https://i.gyazo.com/thumb/1200/ad8b9ed9c4af43555bfb41f185528de4-jpg.jpg
        //   full: https://i.gyazo.com/ad8b9ed9c4af43555bfb41f185528de4.jpg
        hoverZoom.urlReplace(res,
            'img[src*="//i.gyazo.com/thumb/"]',
            /\/thumb\/\w+\/([\da-f]{32})-(\w+)\.\w+$/,
            '/$1.$2'
        );
        callback($(res), pluginName);

        // links to captures, which are images or short videos
        // sample: https://gyazo.com/dac626449383ba897bcd7aa7ee9626e0
        $(document).off('.hzGyazo').on('mouseenter.hzGyazo', 'a[href*="gyazo.com/"]', function () {
            const link = $(this), data = link.data();
            const id = /^https?:\/\/(?:www\.)?gyazo\.com\/([\da-f]{32})(?:[/?#]|$)/.exec(this.href)?.[1];
            if (!id || data.hoverZoomGyazoId === id) return;
            data.hoverZoomGyazoId = id;

            chrome.runtime.sendMessage({ action: 'ajaxGet', url: 'https://api.gyazo.com/api/oembed?url=https://gyazo.com/' + id }, response => {
                try {
                    const { type, url } = JSON.parse(response);
                    // the response has no video address
                    const file = `https://i.gyazo.com/${id}`;
                    // some sites (GitHub) block videos from other sites, but not animated images
                    data.hoverZoomSrc = type !== 'video' ? [url] : options.zoomVideos ? [file + '.mp4', file + '.gif'] : [file + '.gif'];
                    callback(link, pluginName);
                    // Image is displayed if the cursor is still over the link
                    hoverZoom.displayPicFromElement(link);
                } catch {
                    data.hoverZoomGyazoId = undefined; // try again on next hover
                }
            });
        });
    }
});
