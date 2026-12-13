var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'noticiasaominuto.com',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://media-manager.noticiasaominuto.com/480/naom_6a7f1db11a44e.webp
        // original: https://media-manager.noticiasaominuto.com/naom_6a7f1db11a44e.webp
        hoverZoom.urlReplace(res,
            'img[src*="media-manager.noticiasaominuto.com/"]',
            /\/\d+\/(naom_\w+\.\w+)(?:\?.*)?$/,
            '/$1'
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
