var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'SAPO',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://eco.imgix.net/uploads/2026/04/cropped-doc20251212461911011ra-80645.jpg?w=300&q=20&auto=compress,format
        // original: https://eco.imgix.net/uploads/2026/04/cropped-doc20251212461911011ra-80645.jpg
        hoverZoom.urlReplace(res,
            'img[src*="eco.imgix.net/"]',
            /\?.*/,
            '',
            ['article.card', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }

        // sample:   https://thumbs.web.sapo.io/?H=229&W=344&crop=center&delay_optim=1&epic=V2%3AI6pX...&webp=1&Q=80&tv=1
        // original: https://thumbs.web.sapo.io/?H=0&W=4000&delay_optim=1&epic=V2%3AI6pX...&webp=1&Q=80&tv=1
        // "epic" is an encoded token that callback() would unescape and break, so images are attached directly.
        $('img[src*="thumbs.web.sapo.io/"]').each(function () {
            const src = this.src;
            const fullsizeUrl = src.replace(/([?&]H=)\d+/, '$10').replace(/([?&]W=)\d+/, '$14000').replace(/&crop=[^&]*/, '');
            if (fullsizeUrl === src) return;

            const img = $(this), data = img.data();
            data.hoverZoomSrc = [fullsizeUrl];
            data.hoverZoomSrcIndex = 0;
            img.addClass('hoverZoomLink');
        });
    }
});
