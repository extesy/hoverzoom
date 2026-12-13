var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'abola.pt',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // sample:   https://sportal365images.com/process/smp-images-production/abola.pt/11122026/78eb020b-1af7-4034-ab48-8b7bac328b28.jpg?operations=crop(0:0:715:715),fit(112:112)
        // original: https://sportal365images.com/process/smp-images-production/abola.pt/11122026/78eb020b-1af7-4034-ab48-8b7bac328b28.jpg
        hoverZoom.urlReplace(res,
            'img[src*="sportal365images.com/process/"]',
            /\?.*/,
            '',
            ['a', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
