var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Worten',
    version:'1.0',
    prepareImgLinks:function () {
        // sample: https://www.worten.pt/i/375083c8537e19cf68e8322d452b6d44617a4620
        // Images are already loaded at full size and shrunk with CSS. callback() skips links
        // whose url is the same as the thumbnail, so images are attached when they are hovered.
        // In product lists the image is covered by a link, so the whole card is used.
        const images = 'img[src*="/i/"], img[src*="/i2/"]';
        $(document).off('mouseover.hzWorten').on('mouseover.hzWorten', '.product-card__content, ' + images, function () {
            const link = $(this), data = link.data();
            const img = link.is('img') ? this : link.find(images)[0];
            const attached = img && data.hoverZoomSrc && data.hoverZoomSrc[0] === img.src;

            // Only zoom images that have loaded and are shown smaller than their real size.
            if (!img || !img.complete || img.naturalWidth < img.clientWidth * 1.2) {
                if (attached) {
                    delete data.hoverZoomSrc;
                    link.removeClass('hoverZoomLink');
                }
                return;
            }
            if (attached) return;

            data.hoverZoomSrc = [img.src];
            data.hoverZoomSrcIndex = 0;
            link.addClass('hoverZoomLink');
            hoverZoom.displayPicFromElement(link);
        });
    }
});
