var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'RTP',
    version:'1.0',
    prepareImgLinks:function () {
        // sample:   https://cdn-images.rtp.pt/icm/noticias/images/d2/d27d6f10d30d9f3ac4ce9741bdef7083.jpg?w=140&q=75&auto=webp
        // original: https://cdn-images.rtp.pt/icm/noticias/images/d2/d27d6f10d30d9f3ac4ce9741bdef7083.jpg
        // Some images have the original in "src" and the resized one in "srcset". callback() would skip them
        // (same url as the thumbnail), so images are attached directly.
        $('img[src*="cdn-images.rtp.pt/"]').each(function () {
            const fullsizeUrl = this.src.replace(/\?.*/, '');
            if ((this.currentSrc || this.src) === fullsizeUrl) return;

            const img = $(this), data = img.data();
            data.hoverZoomSrc = [fullsizeUrl];
            data.hoverZoomSrcIndex = 0;
            img.addClass('hoverZoomLink');
        });
    }
});
