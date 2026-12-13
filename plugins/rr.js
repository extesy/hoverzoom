var hoverZoomPlugins = hoverZoomPlugins || [];
hoverZoomPlugins.push({
    name:'rr.pt',
    version:'1.0',
    prepareImgLinks:function (callback) {
        var res = [];

        // Originals may be very large (5000px or more), so they are used only when high resolution is enabled.
        // sample:   https://images.rr.pt/4825618214201ca2312e_banner300.jpg
        // medium:   https://images.rr.pt/4825618214201ca2312e_base.jpg
        // original: https://images.rr.pt/4825618214201ca2312e.jpg
        hoverZoom.urlReplace(res,
            'img[src*="images.rr.pt/"]',
            /_(?:base|banner300|square)(\.\w+)$/,
            options.showHighRes ? '$1' : '_base$1',
            // videos have an icon over the image
            ['a.loadMultimedia', '']
        );

        if (res.length) {
            callback($(res), this.name);
        }
    }
});
