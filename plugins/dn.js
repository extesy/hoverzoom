var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'dn.pt',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://media.assettype.com/dn/2026-01-16/gv1cw662/Ricardo_5im_es_Ferreira_2aaa.jpg?w=240&auto=format%2Ccompress&fit=max
        // original: https://media.assettype.com/dn/2026-01-16/gv1cw662/Ricardo_5im_es_Ferreira_2aaa.jpg
        hoverZoom.urlReplace(res,
            'img[src*="media.assettype.com/"]',
            /\?.*/,
            '',
            ['a', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
