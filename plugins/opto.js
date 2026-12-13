var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'OPTO',
    version:'1.0',
    prepareImgLinks:function () {
        // sample: https://cfvod.kaltura.com/p/4526593/sp/452659300/thumbnail/entry_id/1_4mcnytj9/width/0/height/0/quality/85
        // Posters are already loaded at full size (width/0/height/0) and shrunk with CSS. callback() skips links
        // whose url is the same as the thumbnail, so images are attached when they are hovered.
        $(document).off('mouseover.hzOpto').on('mouseover.hzOpto', 'img[src*="kaltura.com/"]', function () {
            const img = $(this), data = img.data();
            const attached = data.hoverZoomSrc && data.hoverZoomSrc[0] === this.src;

            // Only zoom posters that have loaded and are shown smaller than their real size.
            if (!this.complete || this.naturalWidth < this.clientWidth * 1.2) {
                if (attached) {
                    delete data.hoverZoomSrc;
                    img.removeClass('hoverZoomLink');
                }
                return;
            }
            if (attached) return;

            data.hoverZoomSrc = [this.src];
            data.hoverZoomSrcIndex = 0;
            img.addClass('hoverZoomLink');
            hoverZoom.displayPicFromElement(img);
        });
    }
});
