var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'OLX',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://ireland.apollo.olxcdn.com/v1/files/b7wp5uid3532-PT/image;s=365x270;q=50
        // original: https://ireland.apollo.olxcdn.com/v1/files/b7wp5uid3532-PT/image;s=0x0
        hoverZoom.urlReplace(res,
            'img[src*="apollo.olxcdn.com"]',
            /\/image(?:;.*)?$/,
            '/image;s=0x0',
            ['a', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
