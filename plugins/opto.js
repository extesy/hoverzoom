var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'OPTO',
    version:'1.0',
    prepareImgLinks:function () {
        // sample: https://cfvod.kaltura.com/p/4526593/sp/452659300/thumbnail/entry_id/1_4mcnytj9/width/0/height/0/quality/85
        // Posters are already loaded at full size (width/0/height/0) and shrunk with CSS. callback() skips links
        // whose url is the same as the thumbnail, so images are attached when they are hovered.
        $(document).off('mouseover.hzOpto').on('mouseover.hzOpto', 'img[src*="kaltura.com/"]', function () {
            if (this.complete && this.naturalWidth < this.clientWidth * 1.2) return;

            const img = $(this), data = img.data();
            if (data.hoverZoomSrc && data.hoverZoomSrc[0] === this.src) return;

            data.hoverZoomSrc = [this.src];
            data.hoverZoomSrcIndex = 0;
            img.addClass('hoverZoomLink');
            hoverZoom.displayPicFromElement(img);
        });
    }
});
