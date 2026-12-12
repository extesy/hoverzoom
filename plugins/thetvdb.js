var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'TheTVDB',
    version:'1.0',
    prepareImgLinks:function () {
        // thumbnail: https://artworks.thetvdb.com/banners/posters/81189-10_t.jpg
        // original:  https://artworks.thetvdb.com/banners/posters/81189-10.jpg
        const reArtwork = /^https?:\/\/(?:[\w-]+\.)?thetvdb\.com\/banners\//i;
        const reThumb = /_t(\.[a-z]+)(?=\?|$)/i;

        // Most pages load the original and shrink it with CSS. callback() skips links whose
        // url is the same as the thumbnail, so images are attached when they are hovered.
        $(document).off('mouseover.hzTheTVDB').on('mouseover.hzTheTVDB', 'img', function () {
            const url = this.currentSrc || this.src;
            if (!reArtwork.test(url)) return;

            const original = url.replace(reThumb, '$1');
            // nothing to gain when the original is already displayed at (almost) full size
            if (original === url && this.complete && this.naturalWidth < this.clientWidth * 1.2) return;

            const img = $(this), data = img.data();
            if (data.hoverZoomSrc && data.hoverZoomSrc[0] === original) return;

            data.hoverZoomSrc = original === url ? [url] : [original, url];
            data.hoverZoomSrcIndex = 0;
            img.addClass('hoverZoomLink');
            hoverZoom.displayPicFromElement(img);
        });
    }
});
