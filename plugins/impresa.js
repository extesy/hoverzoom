var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Impresa',
    version:'1.0',
    prepareImgLinks:function () {
        // sample:   https://images.impresa.pt/sicnot/2026-11-20-burla-6690fadd/16x9/mw-360
        // original: https://images.impresa.pt/sicnot/2026-11-20-burla-6690fadd
        const reSize = /\/(?:original|\d+x\d+)(?:\/mw-\d+)?(?:\?.*)?$/;

        // "src" is already the original and the resized image comes from <picture>. callback() would skip
        // these images (same url as the thumbnail), so they are attached when they are hovered.
        $(document).off('mouseover.hzImpresa').on('mouseover.hzImpresa', 'img', function () {
            const url = this.currentSrc || this.src;
            if (!/^https?:\/\/images\.impresa\.pt\//.test(url) || !reSize.test(url)) return;

            const original = url.replace(reSize, '');
            const img = $(this), data = img.data();
            if (data.hoverZoomSrc && data.hoverZoomSrc[0] === original) return;

            data.hoverZoomSrc = [original];
            data.hoverZoomSrcIndex = 0;
            img.addClass('hoverZoomLink');
            hoverZoom.displayPicFromElement(img);
        });
    }
});
