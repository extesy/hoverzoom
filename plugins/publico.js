var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'publico.pt',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://imagens.publico.pt/s3/files/500/530/2137530.webp?v=2
        // original: https://imagens.publico.pt/s3/files/original/530/2137530.webp
        // "src" is an empty placeholder and the image comes from <picture>, so it is attached when it is hovered.
        $(document).off('mouseover.hzPublico').on('mouseover.hzPublico', 'img', function () {
            const url = this.currentSrc || this.src;
            const original = url.replace(/^(https?:\/\/imagens\.publico\.pt\/s3\/files\/)\d+\/([^?]+).*$/, '$1original/$2');
            if (original === url) return;

            const img = $(this), data = img.data();
            if (data.hoverZoomSrc && data.hoverZoomSrc[0] === original) return;

            data.hoverZoomSrc = [original];
            data.hoverZoomSrcIndex = 0;
            img.addClass('hoverZoomLink');
            hoverZoom.displayPicFromElement(img);
        });

        // sample:   https://imagens.publicocdn.com/imagens.aspx/823776?tp=KM&w=220
        // original: https://imagens.publicocdn.com/imagens.aspx/823776?tp=KM
        hoverZoom.urlReplace(res,
            'img[src*="imagens.publicocdn.com/"]',
            /&[wh]=\d+/g,
            '',
            ['.block-link__parent', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
