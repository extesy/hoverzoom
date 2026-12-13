var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'IOL',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://img.iol.pt/image/id/6b12edb70cf22114c912a0c2/400.webp
        // original: https://img.iol.pt/image/id/6b12edb70cf22114c912a0c2/
        hoverZoom.urlReplace(res,
            'img[src*="img.iol.pt/image/id/"]',
            /(\/image\/id\/[0-9a-f]+)\/.+$/,
            '$1/',
            ['a', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
