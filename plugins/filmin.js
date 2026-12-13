var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Filmin',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://static.filmin.pt/images/pt/media/24035/6/card_0_3_480x0.jpg
        // original: https://static.filmin.pt/images/pt/media/24035/6/card_0_3_3840x0.jpg
        hoverZoom.urlReplace(res,
            'img[src*="static.filmin."]',
            /_\d+x\d+((?:_i)?\.\w+)(?:\?.*)?$/,
            '_3840x0$1',
            ['a', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
