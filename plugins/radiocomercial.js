var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'radiocomercial.pt',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://radiocomercial.pt/upload/2026/12/sara-bo-95046-sm.webp
        // original: https://radiocomercial.pt/upload/2026/12/sara-bo-95046.webp
        hoverZoom.urlReplace(res,
            'img[src*="/upload/"]',
            /-sm(\.\w+)$/,
            '$1'
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
