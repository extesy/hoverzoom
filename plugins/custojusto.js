var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'CustoJusto',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://prod-images.custojusto.pt/gallery/957594930-fiat-moncayo-1-9td-c-ac.jpg
        // original: https://prod-images.custojusto.pt/full/957594930-fiat-moncayo-1-9td-c-ac.jpg
        hoverZoom.urlReplace(res,
            'img[src*="images.custojusto.pt/gallery/"]',
            '/gallery/',
            '/full/',
            ['.MuiCardActionArea-root', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
