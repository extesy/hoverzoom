var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'wook.pt, bertrand.pt',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://img.wook.pt/images/charles-de-gaulle-bernard-phan/MXwzMzgwODUyOHwzMzM1MTM3OHwxNzkwMzMzNTg3MDAwfHdlYnB8MjM1Mw==/175x
        // original: https://img.wook.pt/images/charles-de-gaulle-bernard-phan/MXwzMzgwODUyOHwzMzM1MTM3OHwxNzkwMzMzNTg3MDAwfHdlYnB8MjM1Mw==/1200x
        hoverZoom.urlReplace(res,
            'img[src*="img.wook.pt/images/"]',
            /\/\d*x\d*$/,
            '/1200x'
        );

        // bertrand.pt uses the same system, with the size written differently in the last part of the url
        hoverZoom.urlReplace(res,
            'img[src*="img.bertrand.pt/images/"]',
            /\/[^\/]*$/,
            '/1200x',
            // mouse events are disabled on the images themselves
            ['picture', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
