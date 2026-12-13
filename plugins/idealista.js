var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'Idealista',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://img4.idealista.pt/blur/591_420_mq/0/id.pro.pt.image.master/e7/a9/66/330341769.webp
        // original: https://img4.idealista.pt/blur/WEB_DETAIL-XL-L/0/id.pro.pt.image.master/e7/a9/66/330341769.webp
        hoverZoom.urlReplace(res,
            'img[src*=".idealista."][src*="/blur/"]',
            /\/blur\/[^\/]+\//,
            '/blur/WEB_DETAIL-XL-L/'
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
